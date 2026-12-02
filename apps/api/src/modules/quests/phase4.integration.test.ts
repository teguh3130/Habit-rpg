/**
 * Phase 4 integration tests: Profile, Character, Quest Templates, Quest CRUD.
 * Runs against real PostgreSQL; cleans up all created users and test templates.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../lib/db.js";

const roomy = { windowMs: 60_000, limit: 10_000 };
const app = createApp({ rateLimits: { register: roomy, login: roomy, refresh: roomy } });
const PASSWORD = "Correct-Horse-9";
const MOBILE = { "X-Client-Platform": "mobile" };

const emails: string[] = [];
const templateIds: string[] = [];

async function createAuthedUser(name = "Aria") {
  const email = `p4-${randomUUID()}@example.test`;
  emails.push(email);
  await request(app).post("/api/v1/auth/register").send({
    email,
    password: PASSWORD,
    displayName: name,
    characterName: `${name} Hero`,
  });
  const loginRes = await request(app).post("/api/v1/auth/login").set(MOBILE).send({ email, password: PASSWORD });
  return {
    email,
    userId: loginRes.body.data.user.id as string,
    token: loginRes.body.data.accessToken as string,
  };
}

const authGet = (path: string, token: string) =>
  request(app).get(path).set("Authorization", `Bearer ${token}`);
const authPost = (path: string, token: string, body: unknown) =>
  request(app).post(path).set("Authorization", `Bearer ${token}`).send(body as object);
const authPatch = (path: string, token: string, body: unknown) =>
  request(app).patch(path).set("Authorization", `Bearer ${token}`).send(body as object);
const authDel = (path: string, token: string) =>
  request(app).delete(path).set("Authorization", `Bearer ${token}`);

afterAll(async () => {
  await prisma.questCompletion.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.quest.deleteMany({ where: { user: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  if (templateIds.length) {
    await prisma.questTemplate.deleteMany({ where: { id: { in: templateIds } } });
  }
  await prisma.$disconnect();
});

describe("Profile management (/users/me)", () => {
  it("reads the authenticated user profile", async () => {
    const u = await createAuthedUser("Lyra");
    const res = await authGet("/api/v1/users/me", u.token);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: u.userId,
      email: u.email,
      displayName: "Lyra",
      timezone: "UTC",
      dailyStreakTarget: 3,
      theme: "dark-fantasy",
    });
  });

  it("supports partial updates without clobbering other fields", async () => {
    const u = await createAuthedUser("Lyra");
    const r1 = await authPatch("/api/v1/users/me", u.token, { displayName: "  Lyra Silver  " });
    expect(r1.status).toBe(200);
    expect(r1.body.data.displayName).toBe("Lyra Silver");
    expect(r1.body.data.timezone).toBe("UTC");

    const r2 = await authPatch("/api/v1/users/me", u.token, { timezone: "Asia/Jakarta", theme: "light-fantasy" });
    expect(r2.status).toBe(200);
    expect(r2.body.data).toMatchObject({
      displayName: "Lyra Silver",
      timezone: "Asia/Jakarta",
      theme: "light-fantasy",
      dailyStreakTarget: 3,
    });
  });

  it("changing dailyStreakTarget does not alter existing streak_days history", async () => {
    const u = await createAuthedUser();
    await prisma.streakDay.create({
      data: { userId: u.userId, localDate: new Date("2026-12-01"), completedDailyQuests: 3, requiredDailyQuests: 3, isQualified: true },
    });
    const res = await authPatch("/api/v1/users/me", u.token, { dailyStreakTarget: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.dailyStreakTarget).toBe(5);
    const day = await prisma.streakDay.findFirstOrThrow({ where: { userId: u.userId } });
    expect(day.requiredDailyQuests).toBe(3);
    expect(day.isQualified).toBe(true);
  });

  it.each([
    ["invalid timezone", { timezone: "Mars/Olympus" }],
    ["numeric offset timezone", { timezone: "+07:00" }],
    ["zero dailyStreakTarget", { dailyStreakTarget: 0 }],
    ["negative dailyStreakTarget", { dailyStreakTarget: -2 }],
    ["excessive dailyStreakTarget", { dailyStreakTarget: 99 }],
    ["invalid theme", { theme: "neon-cyber" }],
    ["db-cased theme", { theme: "DARK_FANTASY" }],
    ["empty displayName", { displayName: "   " }],
    ["attempt to change email", { email: "hacker@example.test" }],
    ["attempt to set totalXp", { totalXp: 5000 }],
    ["empty body", {}],
  ])("rejects %s", async (_label, payload) => {
    const u = await createAuthedUser();
    const res = await authPatch("/api/v1/users/me", u.token, payload);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("isolates profiles between users", async () => {
    const a = await createAuthedUser("Alice");
    const b = await createAuthedUser("Bob");
    const res = await authPatch("/api/v1/users/me", a.token, { displayName: "Alice2" });
    expect(res.status).toBe(200);
    const bMe = await authGet("/api/v1/users/me", b.token);
    expect(bMe.body.data.displayName).toBe("Bob");
  });
});

describe("Character management (/characters/me)", () => {
  it("computes level and progress from totalXp", async () => {
    const u = await createAuthedUser("Kael");
    const initial = await authGet("/api/v1/characters/me", u.token);
    expect(initial.status).toBe(200);
    expect(initial.body.data).toMatchObject({
      characterName: "Kael Hero",
      avatarId: null,
      totalXp: 0,
      level: 1,
      currentLevelXp: 0,
      nextLevelXp: 100,
      progressToNextLevel: 0,
    });

    // 150 XP => level 1 (100 XP) complete, 50/200 into level 2 (0.25)
    await prisma.character.update({ where: { userId: u.userId }, data: { totalXp: 150 } });
    const leveled = await authGet("/api/v1/characters/me", u.token);
    expect(leveled.body.data).toMatchObject({
      totalXp: 150,
      level: 2,
      currentLevelXp: 50,
      nextLevelXp: 200,
      progressToNextLevel: 0.25,
    });
  });

  it("updates characterName and valid level-unlocked avatarId", async () => {
    const u = await createAuthedUser("Kael");
    const res = await authPatch("/api/v1/characters/me", u.token, {
      characterName: "Kael the Brave",
      avatarId: "avatar_wanderer",
    });
    expect(res.status).toBe(200);
    expect(res.body.data.characterName).toBe("Kael the Brave");
    expect(res.body.data.avatarId).toBe("avatar_wanderer");

    // Clear avatar back to null
    const cleared = await authPatch("/api/v1/characters/me", u.token, { avatarId: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.avatarId).toBeNull();
  });

  it("rejects unknown or level-locked avatars", async () => {
    const u = await createAuthedUser();
    const unknown = await authPatch("/api/v1/characters/me", u.token, { avatarId: "avatar_nonexistent" });
    expect(unknown.status).toBe(400);

    // avatar_scholar requires level 3
    const locked = await authPatch("/api/v1/characters/me", u.token, { avatarId: "avatar_scholar" });
    expect(locked.status).toBe(403);
    expect(locked.body.error.code).toBe("AVATAR_LOCKED");
  });

  it("rejects attempts to manipulate totalXp or level", async () => {
    const u = await createAuthedUser();
    expect((await authPatch("/api/v1/characters/me", u.token, { totalXp: 9999 })).status).toBe(400);
    expect((await authPatch("/api/v1/characters/me", u.token, { level: 50 })).status).toBe(400);
  });

  it("requires auth and isolates characters per user", async () => {
    expect((await request(app).get("/api/v1/characters/me")).status).toBe(401);
    const a = await createAuthedUser("Alice");
    const b = await createAuthedUser("Bobby");
    await authPatch("/api/v1/characters/me", a.token, { characterName: "A-Updated" });
    const bChar = await authGet("/api/v1/characters/me", b.token);
    expect(bChar.body.data.characterName).toBe("Bobby Hero");
  });
});

describe("Quest templates (/quest-templates)", () => {
  it("lists active templates with category, questType, search and pagination, hiding inactive ones", async () => {
    const u = await createAuthedUser();
    const inactive = await prisma.questTemplate.create({
      data: {
        slug: `inactive-${randomUUID()}`,
        title: "Secret Inactive Quest",
        description: "Hidden",
        category: "LEARNING",
        defaultXp: 50,
        questType: "DAILY",
        isActive: false,
      },
    });
    templateIds.push(inactive.id);

    const all = await authGet("/api/v1/quest-templates?pageSize=50", u.token);
    expect(all.status).toBe(200);
    expect(all.body.data.items.length).toBeGreaterThanOrEqual(23);
    expect(all.body.data.items.some((t: { id: string }) => t.id === inactive.id)).toBe(false);

    const learning = await authGet("/api/v1/quest-templates?category=LEARNING&questType=DAILY", u.token);
    expect(learning.status).toBe(200);
    expect(learning.body.data.items.length).toBeGreaterThanOrEqual(1);
    for (const item of learning.body.data.items) {
      expect(item.category).toBe("LEARNING");
      expect(item.questType).toBe("DAILY");
    }

    const search = await authGet("/api/v1/quest-templates?q=programming", u.token);
    expect(search.status).toBe(200);
    expect(search.body.data.items.some((t: { slug: string }) => t.slug === "daily-study-programming")).toBe(true);
  });
});

describe("Quest management (/quests)", () => {
  it("creates multiple custom quests without awarding XP", async () => {
    const u = await createAuthedUser();
    const q1 = await authPost("/api/v1/quests", u.token, {
      title: "Practice TypeScript",
      description: "Build Phase 4 cleanly",
      category: "LEARNING",
      xpReward: 40,
      questType: "DAILY",
      schedule: { daysOfWeek: [1, 3, 5] },
    });
    expect(q1.status).toBe(201);
    expect(q1.body.data).toMatchObject({
      title: "Practice TypeScript",
      isBuiltIn: false,
      templateId: null,
      xpReward: 40,
      questType: "DAILY",
      schedule: { daysOfWeek: [1, 3, 5] },
      isActive: true,
      archivedAt: null,
      completionCount: 0,
    });

    const q2 = await authPost("/api/v1/quests", u.token, {
      title: "Second Custom Quest",
      category: "CREATIVITY",
      xpReward: 25,
      questType: "WEEKLY",
      schedule: { weekStartsOn: 1 },
    });
    expect(q2.status).toBe(201);

    // No XP awarded on creation
    const char = await prisma.character.findUniqueOrThrow({ where: { userId: u.userId } });
    expect(char.totalXp).toBe(0);
    expect(await prisma.xpTransaction.count({ where: { userId: u.userId } })).toBe(0);
  });

  it("adopts a built-in template, prevents duplicate active adoption, and allows re-adoption after archive", async () => {
    const u = await createAuthedUser();
    const tpl = await prisma.questTemplate.findFirstOrThrow({ where: { isActive: true, questType: "DAILY" } });

    const created = await authPost("/api/v1/quests", u.token, { templateId: tpl.id });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      templateId: tpl.id,
      isBuiltIn: true,
      title: tpl.title,
      xpReward: tpl.defaultXp,
      category: tpl.category,
      questType: tpl.questType,
    });

    const dup = await authPost("/api/v1/quests", u.token, { templateId: tpl.id });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("TEMPLATE_ALREADY_ADOPTED");

    // Archive and re-adopt
    const del = await authDel(`/api/v1/quests/${created.body.data.id}`, u.token);
    expect(del.status).toBe(200);
    const readopt = await authPost("/api/v1/quests", u.token, { templateId: tpl.id });
    expect(readopt.status).toBe(201);
  });

  it("validates quest fields and schedule shapes", async () => {
    const u = await createAuthedUser();
    expect((await authPost("/api/v1/quests", u.token, { title: "", category: "LEARNING", xpReward: 10, questType: "DAILY" })).status).toBe(400);
    expect((await authPost("/api/v1/quests", u.token, { title: "X", category: "LEARNING", xpReward: 0, questType: "DAILY" })).status).toBe(400);
    expect((await authPost("/api/v1/quests", u.token, { title: "X", category: "LEARNING", xpReward: 9999, questType: "DAILY" })).status).toBe(400);
    // WEEKLY schedule on a DAILY quest
    expect((await authPost("/api/v1/quests", u.token, { title: "X", category: "LEARNING", xpReward: 10, questType: "DAILY", schedule: { weekStartsOn: 1 } })).status).toBe(400);
  });

  it("lists, filters, reads, updates, and isolates quests between users", async () => {
    const a = await createAuthedUser("Alice");
    const b = await createAuthedUser("Bobby");
    const created = await authPost("/api/v1/quests", a.token, {
      title: "Morning Run",
      category: "HEALTH_FITNESS",
      xpReward: 30,
      questType: "DAILY",
    });
    const qId = created.body.data.id as string;

    // B cannot read, update, or archive A's quest
    expect((await authGet(`/api/v1/quests/${qId}`, b.token)).status).toBe(404);
    expect((await authPatch(`/api/v1/quests/${qId}`, b.token, { title: "Stolen" })).status).toBe(404);
    expect((await authDel(`/api/v1/quests/${qId}`, b.token)).status).toBe(404);

    // A can read & update
    expect((await authGet(`/api/v1/quests/${qId}`, a.token)).status).toBe(200);
    const updated = await authPatch(`/api/v1/quests/${qId}`, a.token, { title: "Evening Run", xpReward: 35 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.title).toBe("Evening Run");
    expect(updated.body.data.xpReward).toBe(35);

    // Filter by search
    const list = await authGet("/api/v1/quests?q=Evening&category=HEALTH_FITNESS", a.token);
    expect(list.body.data.items).toHaveLength(1);
  });

  it("locks category/questType when quest has completions, and preserves completion history on archive", async () => {
    const u = await createAuthedUser();
    const created = await authPost("/api/v1/quests", u.token, {
      title: "Read 20m",
      category: "READING",
      xpReward: 20,
      questType: "DAILY",
    });
    const qId = created.body.data.id as string;

    await prisma.questCompletion.create({
      data: { userId: u.userId, questId: qId, periodKey: "2026-12-02", localDate: new Date("2026-12-02"), xpAwarded: 20 },
    });

    const blockedCat = await authPatch(`/api/v1/quests/${qId}`, u.token, { category: "LEARNING" });
    expect(blockedCat.status).toBe(409);
    expect(blockedCat.body.error.code).toBe("QUEST_HAS_HISTORY");

    // Title update is still permitted
    const okTitle = await authPatch(`/api/v1/quests/${qId}`, u.token, { title: "Read 30m" });
    expect(okTitle.status).toBe(200);
    expect(okTitle.body.data.completionCount).toBe(1);

    // Archive hides it from default active list, keeps completion history intact
    const archived = await authDel(`/api/v1/quests/${qId}`, u.token);
    expect(archived.status).toBe(200);
    expect(archived.body.data.archivedAt).not.toBeNull();
    expect(archived.body.data.isActive).toBe(false);

    const activeList = await authGet("/api/v1/quests", u.token);
    expect(activeList.body.data.items).toHaveLength(0);

    const archivedList = await authGet("/api/v1/quests?status=archived", u.token);
    expect(archivedList.body.data.items).toHaveLength(1);
    expect(archivedList.body.data.items[0].completionCount).toBe(1);

    expect(await prisma.questCompletion.count({ where: { questId: qId } })).toBe(1);

    // Archived quest cannot be edited
    expect((await authPatch(`/api/v1/quests/${qId}`, u.token, { title: "Edit Archived" })).status).toBe(409);
  });
});
