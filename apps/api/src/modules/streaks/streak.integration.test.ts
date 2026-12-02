/**
 * Phase 5C-B integration tests: Streak Engine against real PostgreSQL.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../lib/db.js";
import { completeQuest } from "../quests/questCompletion.service.js";
import * as streakService from "./streak.service.js";

const roomy = { windowMs: 60_000, limit: 10_000 };
const app = createApp({ rateLimits: { register: roomy, login: roomy, refresh: roomy } });
const PASSWORD = "Correct-Horse-9";
const MOBILE = { "X-Client-Platform": "mobile" };

const emails: string[] = [];

async function createAuthedUser(timezone = "UTC") {
  const email = `p5c-${randomUUID()}@example.test`;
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
  questType: "DAILY" | "WEEKLY" | "MAIN" = "DAILY",
  xpReward = 20,
) {
  const res = await request(app).post("/api/v1/quests").set("Authorization", `Bearer ${token}`).send({
    title,
    category: "LEARNING",
    xpReward,
    questType,
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}

const completeHttp = (token: string, questId: string) =>
  request(app).post(`/api/v1/quests/${questId}/complete`).set("Authorization", `Bearer ${token}`).send();

afterAll(async () => {
  await prisma.questCompletion.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.quest.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe("Streak Engine — completion & qualification", () => {
  it("tracks 1/3, 2/3, 3/3 (qualifies), and 4/3 (no double streak increment)", async () => {
    const u = await createAuthedUser("Asia/Jakarta");
    const q1 = await createQuest(u.token, "D1");
    const q2 = await createQuest(u.token, "D2");
    const q3 = await createQuest(u.token, "D3");
    const q4 = await createQuest(u.token, "D4");

    const r1 = await completeHttp(u.token, q1.id);
    expect(r1.status).toBe(200);
    expect(r1.body.data.streak).toMatchObject({
      currentStreak: 0,
      bestStreak: 0,
      dailyStreakTarget: 3,
      lastQualifiedDate: null,
      today: { completedDailyQuests: 1, requiredDailyQuests: 3, isQualified: false },
    });

    const r2 = await completeHttp(u.token, q2.id);
    expect(r2.body.data.streak).toMatchObject({
      currentStreak: 0,
      today: { completedDailyQuests: 2, requiredDailyQuests: 3, isQualified: false },
    });

    const r3 = await completeHttp(u.token, q3.id);
    expect(r3.body.data.streak).toMatchObject({
      currentStreak: 1,
      bestStreak: 1,
      today: { completedDailyQuests: 3, requiredDailyQuests: 3, isQualified: true },
    });
    expect(r3.body.data.streak.lastQualifiedDate).toBe(r3.body.data.streak.today.localDate);

    // 4th completion: counter increments, streak does NOT increment again
    const r4 = await completeHttp(u.token, q4.id);
    expect(r4.body.data.streak).toMatchObject({
      currentStreak: 1,
      bestStreak: 1,
      today: { completedDailyQuests: 4, requiredDailyQuests: 3, isQualified: true },
    });

    // Duplicate completion -> 409, counter remains 4
    const dup = await completeHttp(u.token, q1.id);
    expect(dup.status).toBe(409);
    const me = await request(app).get("/api/v1/streaks/me").set("Authorization", `Bearer ${u.token}`);
    expect(me.body.data.today.completedDailyQuests).toBe(4);
  });

  it("excludes WEEKLY and MAIN quests from streak and omits streak from their completion response", async () => {
    const u = await createAuthedUser("UTC");
    const w = await createQuest(u.token, "Weekly", "WEEKLY", 50);
    const m = await createQuest(u.token, "Main", "MAIN", 100);

    const rw = await completeHttp(u.token, w.id);
    expect(rw.status).toBe(200);
    expect(rw.body.data.streak).toBeUndefined();

    const rm = await completeHttp(u.token, m.id);
    expect(rm.status).toBe(200);
    expect(rm.body.data.streak).toBeUndefined();

    expect(await prisma.streakDay.count({ where: { userId: u.userId } })).toBe(0);
  });

  it("preserves StreakDay progress when a completed DAILY quest is archived", async () => {
    const u = await createAuthedUser("UTC");
    const q = await createQuest(u.token, "Archive After");
    await completeHttp(u.token, q.id);
    await request(app).delete(`/api/v1/quests/${q.id}`).set("Authorization", `Bearer ${u.token}`);

    const me = await request(app).get("/api/v1/streaks/me").set("Authorization", `Bearer ${u.token}`);
    expect(me.body.data.today.completedDailyQuests).toBe(1);
  });

  it("aborts with 500 INTERNAL_ERROR when UserStreak row is missing and leaves no partial data", async () => {
    const u = await createAuthedUser("UTC");
    const q = await createQuest(u.token, "Missing UserStreak");
    await prisma.userStreak.delete({ where: { userId: u.userId } });

    const res = await completeHttp(u.token, q.id);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");

    expect(await prisma.questCompletion.count({ where: { questId: q.id } })).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.streakDay.count({ where: { userId: u.userId } })).toBe(0);
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });
    expect(char.totalXp).toBe(0);
  });
});

describe("Streak Engine — business rules (snapshot, timezone preserve, lazy eval, history)", () => {
  it("applies SNAPSHOT rule when dailyStreakTarget changes before vs after StreakDay creation", async () => {
    const u = await createAuthedUser("UTC");
    // Change target BEFORE any StreakDay exists: 3 -> 2
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ dailyStreakTarget: 2 });

    const q1 = await createQuest(u.token, "D1");
    const q2 = await createQuest(u.token, "D2");
    const q3 = await createQuest(u.token, "D3");

    const day1 = new Date("2026-12-01T10:00:00.000Z");
    const r1 = await completeQuest(u.userId, q1.id, day1);
    expect(r1.streak?.today.requiredDailyQuests).toBe(2);

    // Change target AFTER StreakDay exists: 2 -> 5. Today remains 2!
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ dailyStreakTarget: 5 });

    const r2 = await completeQuest(u.userId, q2.id, day1);
    expect(r2.streak?.today.requiredDailyQuests).toBe(2);
    expect(r2.streak?.today.isQualified).toBe(true);
    expect(r2.streak?.currentStreak).toBe(1);

    // Next day uses new target 5
    const day2 = new Date("2026-12-02T10:00:00.000Z");
    const r3 = await completeQuest(u.userId, q3.id, day2);
    expect(r3.streak?.today.requiredDailyQuests).toBe(5);
    expect(r3.streak?.today.isQualified).toBe(false);
  });

  it("handles consecutive days, missed days (lazy eval), and restart from 1 keeping bestStreak", async () => {
    const u = await createAuthedUser("UTC");
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ dailyStreakTarget: 1 });
    const q = await createQuest(u.token, "Daily");

    // Day 1 & Day 2 -> streak 2, best 2
    await completeQuest(u.userId, q.id, new Date("2026-12-01T10:00:00.000Z"));
    const d2 = await completeQuest(u.userId, q.id, new Date("2026-12-02T10:00:00.000Z"));
    expect(d2.streak?.currentStreak).toBe(2);
    expect(d2.streak?.bestStreak).toBe(2);

    // Day 4 (missed Day 3): lazy evaluation reports 0, bestStreak stays 2
    const lazy = await streakService.getMyStreak(u.userId, new Date("2026-12-04T10:00:00.000Z"));
    expect(lazy.currentStreak).toBe(0);
    expect(lazy.bestStreak).toBe(2);
    expect(await prisma.streakDay.count({ where: { userId: u.userId } })).toBe(2); // GET did not create a row

    // Complete on Day 4 -> restarts at 1, bestStreak remains 2
    const d4 = await completeQuest(u.userId, q.id, new Date("2026-12-04T10:00:00.000Z"));
    expect(d4.streak?.currentStreak).toBe(1);
    expect(d4.streak?.bestStreak).toBe(2);
  });

  it("applies PRESERVE rule when timezone shifts westward (no reset, no double increment)", async () => {
    const u = await createAuthedUser("Asia/Tokyo"); // UTC+9
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ dailyStreakTarget: 1 });
    const q1 = await createQuest(u.token, "Q1");
    const q2 = await createQuest(u.token, "Q2");

    // 2026-12-02T16:00:00Z == 2026-12-03 01:00 JST
    const at = new Date("2026-12-02T16:00:00.000Z");
    const first = await completeQuest(u.userId, q1.id, at);
    expect(first.streak?.lastQualifiedDate).toBe("2026-12-03");
    expect(first.streak?.currentStreak).toBe(1);

    // Switch to UTC -> now it is 2026-12-02 (< lastQualifiedDate 2026-12-03)
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ timezone: "UTC" });

    const summary = await streakService.getMyStreak(u.userId, new Date("2026-12-02T16:05:00.000Z"));
    expect(summary.currentStreak).toBe(1); // preserved!
    expect(summary.lastQualifiedDate).toBe("2026-12-03");

    const second = await completeQuest(u.userId, q2.id, new Date("2026-12-02T16:10:00.000Z"));
    expect(second.streak?.currentStreak).toBe(1); // no double increment
    expect(second.streak?.lastQualifiedDate).toBe("2026-12-03"); // never moved backwards
  });

  it("returns GET /streaks/me without creating StreakDay and isolates GET /streaks/history", async () => {
    const a = await createAuthedUser("UTC");
    const b = await createAuthedUser("UTC");
    const qa = await createQuest(a.token, "A-Quest");
    await completeQuest(a.userId, qa.id, new Date("2026-12-01T10:00:00.000Z"));

    // B has no activity today -> GET /me returns 0/3 and creates 0 StreakDay rows
    const bMe = await request(app).get("/api/v1/streaks/me").set("Authorization", `Bearer ${b.token}`);
    expect(bMe.status).toBe(200);
    expect(bMe.body.data.today).toMatchObject({ completedDailyQuests: 0, requiredDailyQuests: 3, isQualified: false });
    expect(await prisma.streakDay.count({ where: { userId: b.userId } })).toBe(0);

    // B history does not see A's StreakDay
    const bHist = await request(app)
      .get("/api/v1/streaks/history?from=2026-11-01&to=2026-12-31")
      .set("Authorization", `Bearer ${b.token}`);
    expect(bHist.status).toBe(200);
    expect(bHist.body.data.items).toHaveLength(0);

    // A history sees its day
    const aHist = await request(app)
      .get("/api/v1/streaks/history?from=2026-11-01&to=2026-12-31")
      .set("Authorization", `Bearer ${a.token}`);
    expect(aHist.status).toBe(200);
    expect(aHist.body.data.items).toHaveLength(1);
    expect(aHist.body.data.items[0].localDate).toBe("2026-12-01");

    // Validation on bad ranges
    expect(
      (await request(app).get("/api/v1/streaks/history?from=2026-12-10&to=2026-12-01").set("Authorization", `Bearer ${a.token}`)).status,
    ).toBe(400);
    expect(
      (await request(app).get("/api/v1/streaks/history?from=2025-01-01&to=2026-12-31").set("Authorization", `Bearer ${a.token}`)).status,
    ).toBe(400);
  });
});

describe("Streak Engine — real PostgreSQL concurrency & atomic rollback", () => {
  it("serializes parallel completions of different DAILY quests for the same user without losing counts or double-incrementing streak", async () => {
    const u = await createAuthedUser("UTC");
    const quests = await Promise.all([
      createQuest(u.token, "C1"),
      createQuest(u.token, "C2"),
      createQuest(u.token, "C3"),
      createQuest(u.token, "C4"),
    ]);

    const responses = await Promise.all(quests.map((q) => completeHttp(u.token, q.id)));
    expect(responses.every((r) => r.status === 200)).toBe(true);

    const day = await prisma.streakDay.findFirstOrThrow({ where: { userId: u.userId } });
    const streak = await prisma.userStreak.findUniqueOrThrow({ where: { userId: u.userId } });
    const completions = await prisma.questCompletion.count({ where: { userId: u.userId } });
    const xpCount = await prisma.xpTransaction.count({ where: { userId: u.userId } });
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });

    expect(completions).toBe(4);
    expect(xpCount).toBe(4);
    expect(char.totalXp).toBe(80);
    expect(day.completedDailyQuests).toBe(4);
    expect(day.requiredDailyQuests).toBe(3);
    expect(day.isQualified).toBe(true);
    expect(streak.currentStreak).toBe(1);
    expect(streak.bestStreak).toBe(1);
  });

  it("handles parallel completions across multiple distinct users consistently", async () => {
    const a = await createAuthedUser("UTC");
    const b = await createAuthedUser("Asia/Jakarta");
    const aQuests = await Promise.all([createQuest(a.token, "A1"), createQuest(a.token, "A2"), createQuest(a.token, "A3")]);
    const bQuests = await Promise.all([createQuest(b.token, "B1"), createQuest(b.token, "B2"), createQuest(b.token, "B3")]);

    const results = await Promise.all([
      ...aQuests.map((q) => completeHttp(a.token, q.id)),
      ...bQuests.map((q) => completeHttp(b.token, q.id)),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);

    const aStreak = await prisma.userStreak.findUniqueOrThrow({ where: { userId: a.userId } });
    const bStreak = await prisma.userStreak.findUniqueOrThrow({ where: { userId: b.userId } });
    expect(aStreak.currentStreak).toBe(1);
    expect(bStreak.currentStreak).toBe(1);
  });

  it("rolls back QuestCompletion, XpTransaction, and Character.totalXp if streak recording fails", async () => {
    const u = await createAuthedUser("UTC");
    const q = await createQuest(u.token, "Rollback Streak", "DAILY", 40);

    const spy = vi.spyOn(streakService, "recordDailyQuestCompletionTx").mockRejectedValueOnce(new Error("Simulated streak failure"));
    try {
      await expect(completeQuest(u.userId, q.id)).rejects.toThrow("Simulated streak failure");
    } finally {
      spy.mockRestore();
    }

    expect(await prisma.questCompletion.count({ where: { questId: q.id } })).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
    expect(await prisma.streakDay.count({ where: { userId: u.userId } })).toBe(0);
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });
    expect(char.totalXp).toBe(0);
  });
});
