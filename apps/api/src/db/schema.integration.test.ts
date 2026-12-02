/**
 * Integration tests against the real local PostgreSQL (DATABASE_URL from root .env).
 * Skipped automatically when no database is configured. Each test creates its own
 * uniquely-named user and removes it afterwards (cascade), leaving other data alone.
 */
import { config } from "dotenv";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

config({ path: resolve(__dirname, "../../../../.env") });
const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("database schema", () => {
  const prisma = new PrismaClient();
  const userIds: string[] = [];

  const makeUser = async () => {
    const u = await prisma.user.create({
      data: {
        email: `test-${randomUUID()}@example.test`,
        passwordHash: "not-a-real-hash",
        profile: { create: { displayName: "Tester", timezone: "Asia/Jakarta" } },
        character: { create: { characterName: "Hero" } },
        streak: { create: {} },
      },
      include: { profile: true, character: true },
    });
    userIds.push(u.id);
    return u;
  };

  const makeQuest = (userId: string, xpReward = 20) =>
    prisma.quest.create({ data: { userId, title: "Read", category: "READING", xpReward, questType: "DAILY" } });

  beforeAll(async () => { await prisma.$connect(); });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it("creates a user with profile and character and applies defaults", async () => {
    const u = await makeUser();
    expect(u.profile?.dailyStreakTarget).toBe(3);
    expect(u.profile?.theme).toBe("SYSTEM");
    expect(u.character?.totalXp).toBe(0);
  });

  it("enforces unique email", async () => {
    const u = await makeUser();
    await expect(prisma.user.create({ data: { email: u.email, passwordHash: "x" } })).rejects.toThrow();
  });

  it("prevents a second completion of the same quest in the same period", async () => {
    const u = await makeUser();
    const q = await makeQuest(u.id);
    const data = { userId: u.id, questId: q.id, periodKey: "2026-12-01", localDate: new Date("2026-12-01"), xpAwarded: 20 };
    await prisma.questCompletion.create({ data });
    await expect(prisma.questCompletion.create({ data })).rejects.toThrow();
    await expect(prisma.questCompletion.create({ data: { ...data, periodKey: "2026-12-02" } })).resolves.toBeTruthy();
  });

  it("makes concurrent duplicate completions race-safe (exactly one wins)", async () => {
    const u = await makeUser();
    const q = await makeQuest(u.id);
    const data = { userId: u.id, questId: q.id, periodKey: "ONCE", localDate: new Date("2026-12-01"), xpAwarded: 20 };
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => prisma.questCompletion.create({ data })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("rejects non-positive rewards and negative XP", async () => {
    const u = await makeUser();
    await expect(makeQuest(u.id, 0)).rejects.toThrow();
    await expect(prisma.character.update({ where: { userId: u.id }, data: { totalXp: -1 } })).rejects.toThrow();
    await expect(prisma.profile.update({ where: { userId: u.id }, data: { dailyStreakTarget: 0 } })).rejects.toThrow();
    await expect(
      prisma.xpTransaction.create({ data: { userId: u.id, characterId: u.character!.id, sourceType: "SYSTEM", sourceId: "x", amount: -5, description: "penalty" } }),
    ).rejects.toThrow();
  });

  it("makes XP grants idempotent per source", async () => {
    const u = await makeUser();
    const data = { userId: u.id, characterId: u.character!.id, sourceType: "QUEST_COMPLETION" as const, sourceId: randomUUID(), amount: 10, description: "x" };
    await prisma.xpTransaction.create({ data });
    await expect(prisma.xpTransaction.create({ data })).rejects.toThrow();
  });

  it("allows one streak row per local date", async () => {
    const u = await makeUser();
    const data = { userId: u.id, localDate: new Date("2026-12-01"), requiredDailyQuests: 3 };
    await prisma.streakDay.create({ data });
    await expect(prisma.streakDay.create({ data })).rejects.toThrow();
  });

  it("prevents duplicate achievement and cosmetic unlocks", async () => {
    const u = await makeUser();
    const ach = await prisma.achievement.findUniqueOrThrow({ where: { code: "first_step" } });
    const item = await prisma.cosmeticItem.findUniqueOrThrow({ where: { code: "avatar_wanderer" } });
    await prisma.userAchievement.create({ data: { userId: u.id, achievementId: ach.id } });
    await expect(prisma.userAchievement.create({ data: { userId: u.id, achievementId: ach.id } })).rejects.toThrow();
    await prisma.cosmeticUnlock.create({ data: { userId: u.id, cosmeticItemId: item.id } });
    await expect(prisma.cosmeticUnlock.create({ data: { userId: u.id, cosmeticItemId: item.id } })).rejects.toThrow();
  });

  it("refuses to hard-delete a quest that has history", async () => {
    const u = await makeUser();
    const q = await makeQuest(u.id);
    await prisma.questCompletion.create({ data: { userId: u.id, questId: q.id, periodKey: "ONCE", localDate: new Date("2026-12-01"), xpAwarded: 20 } });
    await expect(prisma.quest.delete({ where: { id: q.id } })).rejects.toThrow();
  });

  it("cascades all personal data when a user is deleted", async () => {
    const u = await makeUser();
    const q = await makeQuest(u.id);
    await prisma.questCompletion.create({ data: { userId: u.id, questId: q.id, periodKey: "ONCE", localDate: new Date("2026-12-01"), xpAwarded: 20 } });
    await prisma.user.delete({ where: { id: u.id } });
    expect(await prisma.quest.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.questCompletion.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.character.count({ where: { userId: u.id } })).toBe(0);
  });

  it("has the seeded reference data", async () => {
    expect(await prisma.achievement.count()).toBeGreaterThanOrEqual(5);
    expect(await prisma.cosmeticItem.count()).toBeGreaterThanOrEqual(12);
    expect(await prisma.questTemplate.count()).toBeGreaterThanOrEqual(23);
  });
});
