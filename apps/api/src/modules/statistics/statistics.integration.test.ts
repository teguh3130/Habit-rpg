/**
 * Phase 6B integration tests: Statistics Engine & API against real PostgreSQL.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../lib/db.js";
import { getLocalCalendarDate } from "../../lib/questPeriod.js";
import { completeQuest } from "../quests/questCompletion.service.js";
import {
  getActivityStatistics,
  getExperienceStatistics,
  getOverviewStatistics,
} from "./statistics.service.js";

const roomy = { windowMs: 60_000, limit: 10_000 };
const app = createApp({ rateLimits: { register: roomy, login: roomy, refresh: roomy } });
const PASSWORD = "Correct-Horse-9";
const MOBILE = { "X-Client-Platform": "mobile" };

const emails: string[] = [];

async function createAuthedUser(timezone = "UTC") {
  const email = `p6b-${randomUUID()}@example.test`;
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
  category: "LEARNING" | "READING" | "PRODUCTIVITY" | "CREATIVITY" = "LEARNING",
  questType: "DAILY" | "WEEKLY" | "MAIN" = "DAILY",
  xpReward = 25,
  schedule?: Record<string, unknown>,
) {
  const res = await request(app).post("/api/v1/quests").set("Authorization", `Bearer ${token}`).send({
    title,
    category,
    xpReward,
    questType,
    ...(schedule ? { schedule } : {}),
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}

afterAll(async () => {
  await prisma.questCompletion.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.quest.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe("Statistics API — empty account, auth, validation & isolation", () => {
  it("requires authentication on all 4 statistics endpoints", async () => {
    expect((await request(app).get("/api/v1/statistics/overview")).status).toBe(401);
    expect((await request(app).get("/api/v1/statistics/quests")).status).toBe(401);
    expect((await request(app).get("/api/v1/statistics/experience")).status).toBe(401);
    expect((await request(app).get("/api/v1/statistics/activity")).status).toBe(401);
  });

  it("returns zeroed stats and completionRate: null on an empty account", async () => {
    const u = await createAuthedUser("Asia/Jakarta");
    const ov = await request(app).get("/api/v1/statistics/overview").set("Authorization", `Bearer ${u.token}`);
    expect(ov.status).toBe(200);
    expect(ov.body.data.character).toEqual({
      level: 1,
      totalXp: 0,
      currentLevelXp: 0,
      nextLevelXp: 100,
      xpRemainingToNextLevel: 100,
      progressPercentage: 0,
    });
    expect(ov.body.data.xp).toEqual({ today: 0, thisWeek: 0, thisMonth: 0, total: 0 });
    expect(ov.body.data.quests.todayDailyProgress).toEqual({ completed: 0, scheduled: 0, completionRate: null });
    expect(ov.body.data.achievements).toMatchObject({ total: 5, unlocked: 0, locked: 5, recentUnlocked: [] });

    const act = await request(app).get("/api/v1/statistics/activity").set("Authorization", `Bearer ${u.token}`);
    expect(act.status).toBe(200);
    expect(act.body.data.days).toHaveLength(30);
    expect(act.body.data.qualifiedDays).toBe(0);
    expect(act.body.data.qualificationRate).toBe(0);
  });

  it("rejects invalid date formats, from > to, range > 366 days, and future 'to'", async () => {
    const u = await createAuthedUser("UTC");
    const today = getLocalCalendarDate(new Date(), "UTC").localDateStr;
    const future = "2099-12-31";

    for (const url of [
      "/api/v1/statistics/experience?from=not-a-date",
      "/api/v1/statistics/experience?from=2026-12-10&to=2026-12-01",
      "/api/v1/statistics/experience?from=2025-01-01&to=2026-12-01",
      `/api/v1/statistics/experience?from=${today}&to=${future}`,
      "/api/v1/statistics/experience?granularity=yearly",
      "/api/v1/statistics/activity?from=2026-12-10&to=2026-12-01",
      `/api/v1/statistics/activity?to=${future}`,
      `/api/v1/statistics/quests?to=${future}`,
    ]) {
      const res = await request(app).get(url).set("Authorization", `Bearer ${u.token}`);
      expect(res.status).toBe(400);
    }
  });

  it("strictly isolates statistics between User A and User B", async () => {
    const a = await createAuthedUser("UTC");
    const b = await createAuthedUser("UTC");
    const qa = await createQuest(a.token, "A-Quest", "LEARNING", "MAIN", 150);
    await completeQuest(a.userId, qa.id);

    const bOv = await request(app).get("/api/v1/statistics/overview").set("Authorization", `Bearer ${b.token}`);
    expect(bOv.status).toBe(200);
    expect(bOv.body.data.character.totalXp).toBe(0);
    expect(bOv.body.data.quests.totalCompleted).toBe(0);
    expect(bOv.body.data.achievements.unlocked).toBe(0);
  });
});

describe("Statistics Engine — XP, Timezone, Quests, Streaks & Activity", () => {
  it("computes character XP/level, quest counts (including archived), and todayDailyProgress with daysOfWeek", async () => {
    const u = await createAuthedUser("UTC");
    const todayIsoWeekday = getLocalCalendarDate(new Date(), "UTC").isoWeekday;
    const otherWeekday = todayIsoWeekday === 7 ? 1 : todayIsoWeekday + 1;

    const qScheduled = await createQuest(u.token, "Scheduled Today", "LEARNING", "DAILY", 50, {
      daysOfWeek: [todayIsoWeekday],
    });
    await createQuest(u.token, "Not Today", "READING", "DAILY", 20, {
      daysOfWeek: [otherWeekday],
    });
    const qMain = await createQuest(u.token, "Main To Archive", "CREATIVITY", "MAIN", 100);

    await completeQuest(u.userId, qScheduled.id);
    await completeQuest(u.userId, qMain.id);
    // Archive Main quest after completion: must stay in completion history, NOT in activeCount
    await request(app).delete(`/api/v1/quests/${qMain.id}`).set("Authorization", `Bearer ${u.token}`);

    const ov = await request(app).get("/api/v1/statistics/overview").set("Authorization", `Bearer ${u.token}`);
    expect(ov.status).toBe(200);
    expect(ov.body.data.character).toEqual({
      level: 2, // 150 XP -> level 2 (50/200)
      totalXp: 150,
      currentLevelXp: 50,
      nextLevelXp: 200,
      xpRemainingToNextLevel: 150,
      progressPercentage: 25,
    });
    expect(ov.body.data.quests).toMatchObject({
      activeCount: 2, // qScheduled + Not Today
      archivedCount: 1, // qMain
      totalCompleted: 2,
      byType: { DAILY: 1, WEEKLY: 0, MAIN: 1 },
      byCategory: { LEARNING: 1, CREATIVITY: 1, READING: 0, HEALTH_FITNESS: 0, PRODUCTIVITY: 0, PERSONAL_DEVELOPMENT: 0 },
      todayDailyProgress: { completed: 1, scheduled: 1, completionRate: 100 },
    });
    expect(ov.body.data.achievements).toMatchObject({ total: 5, unlocked: 1, locked: 4 });
    expect(ov.body.data.achievements.recentUnlocked[0].code).toBe("first_step");
  });

  it("aggregates XP by Profile.timezone (Asia/Jakarta vs UTC midnight) and computes daily & weekly series", async () => {
    const u = await createAuthedUser("Asia/Jakarta"); // UTC+7
    const q = await createQuest(u.token, "JKT Quest", "LEARNING", "DAILY", 40);
    const w = await createQuest(u.token, "JKT Main", "LEARNING", "MAIN", 60);

    // 2026-12-01T18:00:00Z == 2026-12-02 01:00 WIB (Tuesday in UTC, Wednesday 2026-12-02 in Asia/Jakarta)
    const t1 = new Date("2026-12-01T18:00:00.000Z");
    // 2026-11-30T10:00:00Z == 2026-11-30 17:00 WIB (Monday 2026-11-30 in Asia/Jakarta — previous month, same week!)
    const t0 = new Date("2026-11-30T10:00:00.000Z");

    await completeQuest(u.userId, q.id, t0);
    await completeQuest(u.userId, w.id, t1);

    // Query overview at "now" = 2026-12-02 02:00 WIB (2026-12-01T19:00:00Z)
    const nowJkt = new Date("2026-12-01T19:00:00.000Z");
    const ov = await getOverviewStatistics(u.userId, nowJkt);
    expect(ov.xp).toEqual({
      today: 60, // 2026-12-02 WIB
      thisWeek: 100, // 2026-11-30 (Mon) + 2026-12-02 (Wed)
      thisMonth: 60, // December only
      total: 100,
    });

    const daily = await getExperienceStatistics(
      u.userId,
      { from: "2026-11-30", to: "2026-12-02", granularity: "daily" },
      nowJkt,
    );
    expect(daily.totalXpInRange).toBe(100);
    expect(daily.series).toEqual([
      { periodStart: "2026-11-30", xp: 40 },
      { periodStart: "2026-12-01", xp: 0 },
      { periodStart: "2026-12-02", xp: 60 },
    ]);

    // Weekly series starting mid-week (2026-12-02) still labels periodStart as Monday 2026-11-30
    const weekly = await getExperienceStatistics(
      u.userId,
      { from: "2026-11-25", to: "2026-12-02", granularity: "weekly" },
      nowJkt,
    );
    expect(weekly.series).toEqual([
      { periodStart: "2026-11-23", xp: 0 },
      { periodStart: "2026-11-30", xp: 100 },
    ]);
  });

  it("builds activity calendar without double-counting across QuestCompletion, XpTransaction, and StreakDay", async () => {
    const u = await createAuthedUser("UTC");
    await request(app).patch("/api/v1/users/me").set("Authorization", `Bearer ${u.token}`).send({ dailyStreakTarget: 2 });

    const d1 = await createQuest(u.token, "D1", "LEARNING", "DAILY", 30);
    const d2 = await createQuest(u.token, "D2", "LEARNING", "DAILY", 20);
    const m1 = await createQuest(u.token, "M1", "READING", "MAIN", 50);

    const day1 = new Date("2026-12-01T12:00:00.000Z");
    await Promise.all([
      completeQuest(u.userId, d1.id, day1),
      completeQuest(u.userId, d2.id, day1),
      completeQuest(u.userId, m1.id, day1),
    ]);

    const act = await getActivityStatistics(
      u.userId,
      { from: "2026-12-01", to: "2026-12-02" },
      new Date("2026-12-02T12:00:00.000Z"),
    );

    expect(act.qualifiedDays).toBe(1);
    expect(act.totalDays).toBe(2);
    expect(act.qualificationRate).toBe(50);
    expect(act.days).toEqual([
      {
        localDate: "2026-12-01",
        questsCompleted: 3, // 2 DAILY + 1 MAIN, no multiplication
        xpEarned: 100, // 30 + 20 + 50
        dailyQuestsCompleted: 2,
        dailyTarget: 2,
        isQualified: true,
      },
      {
        localDate: "2026-12-02",
        questsCompleted: 0,
        xpEarned: 0,
        dailyQuestsCompleted: 0,
        dailyTarget: 2,
        isQualified: false,
      },
    ]);
  });
});
