/**
 * Phase 5B integration tests: Quest Completion & XP Ledger against real PostgreSQL.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../lib/db.js";
import * as experienceService from "../experience/experience.service.js";
import { completeQuest } from "./questCompletion.service.js";

const roomy = { windowMs: 60_000, limit: 10_000 };
const app = createApp({ rateLimits: { register: roomy, login: roomy, refresh: roomy } });
const PASSWORD = "Correct-Horse-9";
const MOBILE = { "X-Client-Platform": "mobile" };

const emails: string[] = [];

async function createAuthedUser(timezone = "UTC") {
  const email = `p5b-${randomUUID()}@example.test`;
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

async function createQuest(token: string, body: Record<string, unknown>) {
  const res = await request(app).post("/api/v1/quests").set("Authorization", `Bearer ${token}`).send(body);
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}

const completeHttp = (token: string, questId: string, body?: Record<string, unknown>) => {
  const req = request(app).post(`/api/v1/quests/${questId}/complete`).set("Authorization", `Bearer ${token}`);
  return body ? req.send(body) : req.send();
};

afterAll(async () => {
  await prisma.questCompletion.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.quest.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe("POST /api/v1/quests/:id/complete", () => {
  it("completes a DAILY quest, records XpTransaction, increments Character.totalXp, and levels up", async () => {
    const u = await createAuthedUser("Asia/Jakarta");
    const q = await createQuest(u.token, {
      title: "Deep Work",
      category: "PRODUCTIVITY",
      xpReward: 100,
      questType: "DAILY",
    });

    const res = await completeHttp(u.token, q.id);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.completion).toMatchObject({
      questId: q.id,
      xpAwarded: 100,
    });
    expect(res.body.data.xp).toMatchObject({
      awarded: 100,
      totalXp: 100,
      level: 2,
      previousLevel: 1,
      leveledUp: true,
      currentLevelXp: 0,
      nextLevelXp: 200,
    });
    expect(res.body.data.quest.completionCount).toBe(1);

    const txRows = await prisma.xpTransaction.findMany({ where: { userId: u.userId } });
    expect(txRows).toHaveLength(1);
    expect(txRows[0]).toMatchObject({
      sourceType: "QUEST_COMPLETION",
      sourceId: res.body.data.completion.id,
      amount: 100,
    });

    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });
    expect(char.totalXp).toBe(100);
  });

  it("blocks duplicate DAILY completion on the same local date and allows completion on the next local date", async () => {
    const u = await createAuthedUser("Asia/Jakarta");
    const q = await createQuest(u.token, {
      title: "Read 20m",
      category: "READING",
      xpReward: 25,
      questType: "DAILY",
    });

    // 2026-12-02 23:50 WIB == 2026-12-02 16:50 UTC
    const day1Late = new Date("2026-12-02T16:50:00.000Z");
    const first = await completeQuest(u.userId, q.id, day1Late);
    expect(first.completion.periodKey).toBe("2026-12-02");

    // Same local date -> 409 QUEST_ALREADY_COMPLETED
    await expect(completeQuest(u.userId, q.id, new Date("2026-12-02T16:55:00.000Z"))).rejects.toMatchObject({
      status: 409,
      code: "QUEST_ALREADY_COMPLETED",
    });

    // 2026-12-03 00:05 WIB == 2026-12-02 17:05 UTC -> next local day succeeds
    const second = await completeQuest(u.userId, q.id, new Date("2026-12-02T17:05:00.000Z"));
    expect(second.completion.periodKey).toBe("2026-12-03");
    expect(second.xp.totalXp).toBe(50);
  });

  it("rejects DAILY quest on an unscheduled weekday", async () => {
    const u = await createAuthedUser("UTC");
    // 2026-12-02 is Wednesday (isoWeekday = 3); schedule only Monday (1) & Friday (5)
    const q = await createQuest(u.token, {
      title: "Gym",
      category: "HEALTH_FITNESS",
      xpReward: 40,
      questType: "DAILY",
      schedule: { daysOfWeek: [1, 5] },
    });

    await expect(completeQuest(u.userId, q.id, new Date("2026-12-02T10:00:00.000Z"))).rejects.toMatchObject({
      status: 409,
      code: "QUEST_NOT_SCHEDULED_TODAY",
    });
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
  });

  it("enforces WEEKLY period uniqueness and supports custom weekStartsOn across week rollovers", async () => {
    const u = await createAuthedUser("UTC");
    const q = await createQuest(u.token, {
      title: "Weekly Review",
      category: "PRODUCTIVITY",
      xpReward: 50,
      questType: "WEEKLY",
      schedule: { weekStartsOn: 7 }, // Sunday start
    });

    // Wednesday 2026-12-02 -> week started Sunday 2026-11-29
    const w1 = await completeQuest(u.userId, q.id, new Date("2026-12-02T10:00:00.000Z"));
    expect(w1.completion.periodKey).toBe("2026-11-29");

    // Saturday 2026-12-05 -> still same week
    await expect(completeQuest(u.userId, q.id, new Date("2026-12-05T10:00:00.000Z"))).rejects.toMatchObject({
      status: 409,
      code: "QUEST_ALREADY_COMPLETED",
    });

    // Sunday 2026-12-06 -> new week starts 2026-12-06
    const w2 = await completeQuest(u.userId, q.id, new Date("2026-12-06T10:00:00.000Z"));
    expect(w2.completion.periodKey).toBe("2026-12-06");
    expect(w2.xp.totalXp).toBe(100);
  });

  it("completes MAIN quest once even if past dueDate, and rejects a second attempt", async () => {
    const u = await createAuthedUser("UTC");
    const q = await createQuest(u.token, {
      title: "Launch Project",
      category: "LEARNING",
      xpReward: 200,
      questType: "MAIN",
      schedule: { dueDate: "2020-01-01" },
    });

    const first = await completeHttp(u.token, q.id);
    expect(first.status).toBe(200);
    expect(first.body.data.completion.periodKey).toBe("MAIN");
    expect(first.body.data.xp.totalXp).toBe(200);

    const second = await completeHttp(u.token, q.id);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("QUEST_ALREADY_COMPLETED");
  });

  it("rejects inactive, archived, and other users' quests", async () => {
    const a = await createAuthedUser();
    const b = await createAuthedUser();

    const inactive = await createQuest(a.token, {
      title: "Paused",
      category: "READING",
      xpReward: 15,
      questType: "DAILY",
    });
    await request(app).patch(`/api/v1/quests/${inactive.id}`).set("Authorization", `Bearer ${a.token}`).send({ isActive: false });
    const rInactive = await completeHttp(a.token, inactive.id);
    expect(rInactive.status).toBe(409);
    expect(rInactive.body.error.code).toBe("QUEST_INACTIVE");

    const archived = await createQuest(a.token, {
      title: "Old",
      category: "READING",
      xpReward: 15,
      questType: "DAILY",
    });
    await request(app).delete(`/api/v1/quests/${archived.id}`).set("Authorization", `Bearer ${a.token}`);
    const rArchived = await completeHttp(a.token, archived.id);
    expect(rArchived.status).toBe(409);
    expect(rArchived.body.error.code).toBe("QUEST_ARCHIVED");

    // B tries to complete A's quest -> 404 (no leak)
    const rOther = await completeHttp(b.token, inactive.id);
    expect(rOther.status).toBe(404);
  });

  it("rejects request body attempts to manipulate XP, userId, or completion timestamps", async () => {
    const u = await createAuthedUser();
    const q = await createQuest(u.token, {
      title: "Clean Body",
      category: "LEARNING",
      xpReward: 20,
      questType: "DAILY",
    });

    for (const badBody of [
      { xpAwarded: 9999 },
      { totalXp: 9999 },
      { userId: randomUUID() },
      { completedAt: "2020-01-01T00:00:00.000Z" },
      { periodKey: "2099-01-01" },
      { localDate: "2099-01-01" },
    ]) {
      const res = await completeHttp(u.token, q.id, badBody);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }

    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
  });

  it("allows only one winner under concurrent completion requests and keeps XP ledger consistent", async () => {
    const u = await createAuthedUser();
    const q = await createQuest(u.token, {
      title: "Race Test",
      category: "CREATIVITY",
      xpReward: 35,
      questType: "DAILY",
    });

    const responses = await Promise.all(Array.from({ length: 5 }, () => completeHttp(u.token, q.id)));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(4);

    const completions = await prisma.questCompletion.count({ where: { questId: q.id } });
    const txAgg = await prisma.xpTransaction.aggregate({ where: { userId: u.userId }, _sum: { amount: true }, _count: true });
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });

    expect(completions).toBe(1);
    expect(txAgg._count).toBe(1);
    expect(txAgg._sum.amount).toBe(35);
    expect(char.totalXp).toBe(35);
  });

  it("rolls back QuestCompletion if XP awarding fails inside the transaction", async () => {
    const u = await createAuthedUser();
    const q = await createQuest(u.token, {
      title: "Rollback Test",
      category: "LEARNING",
      xpReward: 45,
      questType: "DAILY",
    });

    const spy = vi.spyOn(experienceService, "awardXpTx").mockRejectedValueOnce(new Error("Simulated DB failure"));
    try {
      await expect(completeQuest(u.userId, q.id)).rejects.toThrow("Simulated DB failure");
    } finally {
      spy.mockRestore();
    }

    expect(await prisma.questCompletion.count({ where: { questId: q.id } })).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });
    expect(char.totalXp).toBe(0);
  });

  it("aborts completion with 500 INTERNAL_ERROR when the user's Profile row is missing", async () => {
    const u = await createAuthedUser("Asia/Jakarta");
    const q = await createQuest(u.token, {
      title: "Missing Profile Test",
      category: "LEARNING",
      xpReward: 30,
      questType: "DAILY",
    });

    await prisma.profile.delete({ where: { userId: u.userId } });

    const res = await completeHttp(u.token, q.id);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
    });

    expect(await prisma.questCompletion.count({ where: { questId: q.id } })).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });
    expect(char.totalXp).toBe(0);
  });
});
