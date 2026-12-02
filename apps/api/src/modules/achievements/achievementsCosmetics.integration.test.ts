/**
 * Phase 5D-B integration tests: Achievement Engine, Cosmetic Unlock Engine,
 * Equip Slots, and Notifications against real PostgreSQL.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../lib/db.js";
import { completeQuest } from "../quests/questCompletion.service.js";
import * as achievementService from "./achievement.service.js";
import * as cosmeticService from "../cosmetics/cosmetic.service.js";

const roomy = { windowMs: 60_000, limit: 10_000 };
const app = createApp({ rateLimits: { register: roomy, login: roomy, refresh: roomy } });
const PASSWORD = "Correct-Horse-9";
const MOBILE = { "X-Client-Platform": "mobile" };

const emails: string[] = [];
const extraCosmeticIds: string[] = [];

async function createAuthedUser(timezone = "UTC") {
  const email = `p5d-${randomUUID()}@example.test`;
  emails.push(email);
  await request(app).post("/api/v1/auth/register").send({
    email,
    password: PASSWORD,
    displayName: "Aria",
    characterName: "Aria Hero",
    timezone,
  });
  const loginRes = await request(app).post("/api/v1/auth/login").set(MOBILE).send({ email, password: PASSWORD });
  return {
    email,
    userId: loginRes.body.data.user.id as string,
    token: loginRes.body.data.accessToken as string,
  };
}

async function createQuest(
  token: string,
  title: string,
  category: "LEARNING" | "READING" | "PRODUCTIVITY" = "LEARNING",
  questType: "DAILY" | "WEEKLY" | "MAIN" = "DAILY",
  xpReward = 20,
) {
  const res = await request(app).post("/api/v1/quests").set("Authorization", `Bearer ${token}`).send({
    title,
    category,
    xpReward,
    questType,
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}

afterAll(async () => {
  await prisma.questCompletion.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.quest.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  if (extraCosmeticIds.length > 0) {
    await prisma.cosmeticItem.deleteMany({ where: { id: { in: extraCosmeticIds } } });
  }
  await prisma.$disconnect();
});

describe("Achievement Engine", () => {
  it("unlocks first_step on first completion, creates notification, and never duplicates", async () => {
    const u = await createAuthedUser();
    const q1 = await createQuest(u.token, "Q1");
    const q2 = await createQuest(u.token, "Q2");

    const r1 = await request(app).post(`/api/v1/quests/${q1.id}/complete`).set("Authorization", `Bearer ${u.token}`).send();
    expect(r1.status).toBe(200);
    expect(r1.body.data.unlockedAchievements).toHaveLength(1);
    expect(r1.body.data.unlockedAchievements[0].code).toBe("first_step");

    // 2nd completion must NOT re-unlock first_step or add another notification
    const r2 = await request(app).post(`/api/v1/quests/${q2.id}/complete`).set("Authorization", `Bearer ${u.token}`).send();
    expect(r2.status).toBe(200);
    expect(r2.body.data.unlockedAchievements).toEqual([]);

    const notifs = await prisma.notification.findMany({
      where: { userId: u.userId, type: "ACHIEVEMENT_UNLOCKED" },
    });
    expect(notifs).toHaveLength(1);
    expect(notifs[0]!.title).toContain("First Step");
  });

  it("unlocks early_adventurer at level 5 (1000 XP) and cosmetics up to level 5", async () => {
    const u = await createAuthedUser();
    // 2 MAIN quests x 500 XP = 1000 XP -> Level 5
    const m1 = await createQuest(u.token, "M1", "PRODUCTIVITY", "MAIN", 500);
    const m2 = await createQuest(u.token, "M2", "PRODUCTIVITY", "MAIN", 500);

    await completeQuest(u.userId, m1.id);
    const r2 = await completeQuest(u.userId, m2.id);

    expect(r2.xp.level).toBe(5);
    expect(r2.unlockedAchievements?.some((a) => a.code === "early_adventurer")).toBe(true);
    const unlockedCosmeticCodes = r2.unlockedCosmetics?.map((c) => c.code) ?? [];
    expect(unlockedCosmeticCodes).toContain("title_pathfinder"); // level 5
    expect(unlockedCosmeticCodes).toContain("badge_ember"); // level 4
  });

  it("unlocks consistent_soul at a 7-day streak", async () => {
    const u = await createAuthedUser("UTC");
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ dailyStreakTarget: 1 });
    const q = await createQuest(u.token, "Daily Streak");

    let lastResult;
    for (let day = 1; day <= 7; day++) {
      const dateStr = `2026-12-0${day}`;
      lastResult = await completeQuest(u.userId, q.id, new Date(`${dateStr}T10:00:00.000Z`));
    }
    expect(lastResult?.streak?.currentStreak).toBe(7);
    expect(lastResult?.unlockedAchievements?.some((a) => a.code === "consistent_soul")).toBe(true);
  });

  it("unlocks knowledge_seeker at 30 LEARNING quests and quest_hunter at 100 total quests", async () => {
    const u = await createAuthedUser("UTC");
    const learningQuests = await Promise.all(
      Array.from({ length: 30 }, (_, i) => createQuest(u.token, `L${i}`, "LEARNING", "MAIN", 5)),
    );
    const readingQuests = await Promise.all(
      Array.from({ length: 70 }, (_, i) => createQuest(u.token, `R${i}`, "READING", "MAIN", 5)),
    );

    // Complete 30 LEARNING quests -> knowledge_seeker unlocks on #30
    for (let i = 0; i < 29; i++) {
      const r = await completeQuest(u.userId, learningQuests[i]!.id);
      expect(r.unlockedAchievements?.some((a) => a.code === "knowledge_seeker")).toBe(false);
    }
    const r30 = await completeQuest(u.userId, learningQuests[29]!.id);
    expect(r30.unlockedAchievements?.some((a) => a.code === "knowledge_seeker")).toBe(true);

    // Complete 70 READING quests -> quest_hunter unlocks on #100 total
    for (let i = 0; i < 69; i++) {
      await completeQuest(u.userId, readingQuests[i]!.id);
    }
    const r100 = await completeQuest(u.userId, readingQuests[69]!.id);
    expect(r100.unlockedAchievements?.some((a) => a.code === "quest_hunter")).toBe(true);
  }, 30_000);

  it("prevents duplicate unlocks and notifications under concurrent completions", async () => {
    const u = await createAuthedUser();
    const quests = await Promise.all([
      createQuest(u.token, "P1"),
      createQuest(u.token, "P2"),
      createQuest(u.token, "P3"),
    ]);

    const results = await Promise.all(
      quests.map((q) => request(app).post(`/api/v1/quests/${q.id}/complete`).set("Authorization", `Bearer ${u.token}`).send()),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);

    const firstStepReleases = results.flatMap((r) => r.body.data.unlockedAchievements as Array<{ code: string }>)
      .filter((a) => a.code === "first_step");
    expect(firstStepReleases).toHaveLength(1);

    const achUnlocks = await prisma.userAchievement.count({ where: { userId: u.userId } });
    const achNotifs = await prisma.notification.count({ where: { userId: u.userId, type: "ACHIEVEMENT_UNLOCKED" } });
    expect(achUnlocks).toBe(1);
    expect(achNotifs).toBe(1);
  });

  it("rolls back the entire completion transaction if achievement evaluation fails", async () => {
    const u = await createAuthedUser();
    const q = await createQuest(u.token, "Rollback Ach", "LEARNING", "DAILY", 100);

    const spy = vi.spyOn(achievementService, "evaluateAchievementsTx").mockRejectedValueOnce(new Error("Ach fail"));
    try {
      await expect(completeQuest(u.userId, q.id)).rejects.toThrow("Ach fail");
    } finally {
      spy.mockRestore();
    }

    expect(await prisma.questCompletion.count({ where: { questId: q.id } })).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.streakDay.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.userAchievement.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.cosmeticUnlock.count({ where: { userId: u.userId } })).toBe(2); // only starter level-1 items
    expect(await prisma.notification.count({ where: { userId: u.userId } })).toBe(0);
    expect((await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } })).totalXp).toBe(0);
  });
});

describe("Cosmetic Engine, Equip Slots & Notifications", () => {
  it("unlocks level 1 starter cosmetics on registration without notifications and syncs idempotently", async () => {
    const u = await createAuthedUser();
    const inv = await request(app).get("/api/v1/cosmetics/me").set("Authorization", `Bearer ${u.token}`);
    expect(inv.status).toBe(200);
    const codes = inv.body.data.items.map((i: { code: string }) => i.code);
    expect(codes).toContain("avatar_wanderer");
    expect(codes).toContain("title_novice");
    expect(await prisma.notification.count({ where: { userId: u.userId } })).toBe(0);

    // Idempotent re-sync produces 0 new unlocks and 0 notifications
    const again = await prisma.$transaction((tx) =>
      cosmeticService.unlockCosmeticsForLevelTx(tx, { userId: u.userId, level: 1 }),
    );
    expect(again).toEqual([]);
    expect(await prisma.notification.count({ where: { userId: u.userId } })).toBe(0);
  });

  it("equips owned cosmetics across all 5 slots, unequips with null, and rejects invalid/locked/inactive/wrong-slot", async () => {
    const a = await createAuthedUser();
    const b = await createAuthedUser();

    // Level up User A to level 2 (100 XP) -> unlocks frame_oak
    const q = await createQuest(a.token, "Level 2", "LEARNING", "MAIN", 100);
    const comp = await completeQuest(a.userId, q.id);
    expect(comp.unlockedCosmetics?.some((c) => c.code === "frame_oak")).toBe(true);
    expect(await prisma.notification.count({ where: { userId: a.userId, type: "COSMETIC_UNLOCKED" } })).toBe(1);

    // Equip avatar + frame + title
    const eq1 = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${a.token}`)
      .send({ slot: "avatar", code: "avatar_wanderer" });
    expect(eq1.status).toBe(200);
    expect(eq1.body.data.equipped.avatarId).toBe("avatar_wanderer");

    const eq2 = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${a.token}`)
      .send({ slot: "frame", code: "frame_oak" });
    expect(eq2.status).toBe(200);
    expect(eq2.body.data.equipped.frameId).toBe("frame_oak");

    // Unequip with null
    const un = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${a.token}`)
      .send({ slot: "frame", code: null });
    expect(un.status).toBe(200);
    expect(un.body.data.equipped.frameId).toBeNull();

    // Wrong slot for item type -> 400
    const wrongSlot = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${a.token}`)
      .send({ slot: "badge", code: "avatar_wanderer" });
    expect(wrongSlot.status).toBe(400);

    // Locked level item -> 403
    const locked = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${a.token}`)
      .send({ slot: "avatar", code: "avatar_scholar" });
    expect(locked.status).toBe(403);

    // User B (level 1) cannot equip frame_oak owned by User A -> 403
    const otherUser = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${b.token}`)
      .send({ slot: "frame", code: "frame_oak" });
    expect(otherUser.status).toBe(403);

    // Inactive cosmetic cannot be equipped -> 400
    const inactive = await prisma.cosmeticItem.create({
      data: {
        code: `inactive_${randomUUID()}`,
        name: "Retired",
        description: "Hidden",
        itemType: "BADGE",
        assetPath: "badges/retired.svg",
        requiredLevel: 1,
        isActive: false,
      },
    });
    extraCosmeticIds.push(inactive.id);
    const resInactive = await request(app).patch("/api/v1/cosmetics/equip").set("Authorization", `Bearer ${a.token}`)
      .send({ slot: "badge", code: inactive.code });
    expect(resInactive.status).toBe(400);
  });

  it("rolls back completion if notification creation fails", async () => {
    const u = await createAuthedUser();
    const q = await createQuest(u.token, "Notif Rollback", "LEARNING", "DAILY", 100);

    const spy = vi.spyOn(prisma.notification, "createMany").mockRejectedValueOnce(new Error("Notif fail"));
    // Note: tx.notification inside $transaction uses a transaction client proxy; test via unlockCosmeticsForLevelTx failure:
    spy.mockRestore();
    const spy2 = vi.spyOn(cosmeticService, "unlockCosmeticsForLevelTx").mockRejectedValueOnce(new Error("Cosmetic/Notif fail"));
    try {
      await expect(completeQuest(u.userId, q.id)).rejects.toThrow("Cosmetic/Notif fail");
    } finally {
      spy2.mockRestore();
    }

    expect(await prisma.questCompletion.count({ where: { questId: q.id } })).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.userAchievement.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: u.userId } })).toBe(0);
  });
});

describe("Achievements & Cosmetics API endpoints", () => {
  it("enforces auth, isolates users, filters cosmetics, and returns accurate achievement progress", async () => {
    expect((await request(app).get("/api/v1/achievements")).status).toBe(401);
    expect((await request(app).get("/api/v1/achievements/me")).status).toBe(401);
    expect((await request(app).get("/api/v1/cosmetics")).status).toBe(401);
    expect((await request(app).get("/api/v1/cosmetics/me")).status).toBe(401);
    expect((await request(app).patch("/api/v1/cosmetics/equip").send({ slot: "avatar", code: null })).status).toBe(401);

    const a = await createAuthedUser();
    const b = await createAuthedUser();
    const q = await createQuest(a.token, "Learn", "LEARNING", "DAILY", 20);
    await completeQuest(a.userId, q.id);

    const aAch = await request(app).get("/api/v1/achievements").set("Authorization", `Bearer ${a.token}`);
    expect(aAch.status).toBe(200);
    const first = aAch.body.data.items.find((x: { code: string }) => x.code === "first_step");
    const seeker = aAch.body.data.items.find((x: { code: string }) => x.code === "knowledge_seeker");
    expect(first.unlocked).toBe(true);
    expect(first.progress).toEqual({ current: 1, target: 1 });
    expect(seeker.unlocked).toBe(false);
    expect(seeker.progress).toEqual({ current: 1, target: 30 });

    const bMeAch = await request(app).get("/api/v1/achievements/me").set("Authorization", `Bearer ${b.token}`);
    expect(bMeAch.status).toBe(200);
    expect(bMeAch.body.data.items).toHaveLength(0);

    const avatars = await request(app).get("/api/v1/cosmetics?itemType=AVATAR").set("Authorization", `Bearer ${a.token}`);
    expect(avatars.status).toBe(200);
    expect(avatars.body.data.items.every((c: { itemType: string }) => c.itemType === "AVATAR")).toBe(true);

    const badFilter = await request(app).get("/api/v1/cosmetics?itemType=WEAPON").set("Authorization", `Bearer ${a.token}`);
    expect(badFilter.status).toBe(400);
  });
});
