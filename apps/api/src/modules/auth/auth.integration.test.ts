/**
 * Integration tests: real Express app + real PostgreSQL (DATABASE_URL from root .env).
 * Every account is created with a unique @example.test address and deleted afterwards.
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { SignJWT } from "jose";
import { afterAll, describe, expect, it } from "vitest";
import { env } from "../../config/env.js";
import { createApp } from "../../app.js";
import { prisma } from "../../lib/db.js";
import { hashRefreshToken, signAccessToken, verifyAccessToken } from "../../lib/tokens.js";

const roomy = { windowMs: 60_000, limit: 10_000 };
const app = createApp({ rateLimits: { register: roomy, login: roomy, refresh: roomy } });
const PASSWORD = "Correct-Horse-9";
const WEB = { Origin: env.WEB_ORIGIN, "X-Client-Platform": "web" };
const MOBILE = { "X-Client-Platform": "mobile" };

const emails: string[] = [];
const newEmail = () => { const e = `auth-${randomUUID()}@example.test`; emails.push(e); return e; };

async function register(email = newEmail(), extra: Record<string, unknown> = {}) {
  const res = await request(app).post("/api/v1/auth/register").send({
    email, password: PASSWORD, displayName: "Aria", characterName: "Aria the Bold", ...extra,
  });
  return { res, email };
}
const mobileLogin = (email: string, password = PASSWORD) =>
  request(app).post("/api/v1/auth/login").set(MOBILE).send({ email, password });
const webLogin = (email: string) => request(app).post("/api/v1/auth/login").set(WEB).send({ email, password: PASSWORD });
const cookieOf = (res: request.Response) => {
  const raw = ([] as string[]).concat(res.headers["set-cookie"] ?? []).find((c) => c.startsWith("hr_refresh="));
  return raw;
};
const cookieValue = (res: request.Response) => cookieOf(res)!.split(";")[0]!.split("=")[1]!;
const refreshMobile = (refreshToken: string) => request(app).post("/api/v1/auth/refresh").set(MOBILE).send({ refreshToken });
const me = (token?: string) => {
  const r = request(app).get("/api/v1/users/me");
  return token ? r.set("Authorization", `Bearer ${token}`) : r;
};

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe("POST /auth/register", () => {
  it("creates account, profile, character and streak with defaults", async () => {
    const { res, email } = await register();
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({
      email,
      emailVerifiedAt: null,
      displayName: "Aria",
      timezone: "UTC",
      dailyStreakTarget: 3,
      theme: "dark-fantasy",
      character: { characterName: "Aria the Bold", totalXp: 0, level: 1 },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/i);
    const row = await prisma.user.findUniqueOrThrow({ where: { email }, include: { profile: true, character: true, streak: true } });
    expect(row.profile && row.character && row.streak).toBeTruthy();
    expect(row.streak).toMatchObject({ currentStreak: 0, bestStreak: 0 });
  });

  it("stores only an Argon2id hash of the password", async () => {
    const { email } = await register();
    const { passwordHash } = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(passwordHash).toMatch(/^\$argon2id\$/);
    expect(passwordHash).not.toContain(PASSWORD);
  });

  it("normalises email and rejects duplicates (case-insensitive)", async () => {
    const { email } = await register();
    const dup = await register(email.toUpperCase());
    emails.pop(); // same normalised address
    expect(dup.res.status).toBe(409);
    expect(dup.res.body.error.code).toBe("EMAIL_UNAVAILABLE");
    expect(await prisma.user.count({ where: { email } })).toBe(1);
  });

  it("accepts a valid IANA timezone and rejects an unknown one", async () => {
    const ok = await register(undefined, { timezone: "Asia/Jakarta" });
    expect(ok.res.body.data.user.timezone).toBe("Asia/Jakarta");
    const bad = await register(undefined, { timezone: "Mars/Olympus" });
    expect(bad.res.status).toBe(400);
  });

  it.each([
    ["weak password", { password: "short1" }],
    ["password without digit", { password: "onlyletters-here" }],
    ["bad email", { email: "not-an-email" }],
    ["short display name", { displayName: "A" }],
    ["missing character name", { characterName: undefined }],
  ])("rejects %s with a validation error", async (_n, override) => {
    const res = await request(app).post("/api/v1/auth/register").send({
      email: newEmail(), password: PASSWORD, displayName: "Aria", characterName: "Hero", ...override,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("ignores client-supplied identity/privilege fields", async () => {
    const { res, email } = await register(undefined, { id: randomUUID(), emailVerifiedAt: new Date().toISOString(), totalXp: 9999 });
    expect(res.status).toBe(201);
    const row = await prisma.user.findUniqueOrThrow({ where: { email }, include: { character: true } });
    expect(row.emailVerifiedAt).toBeNull();
    expect(row.character?.totalXp).toBe(0);
  });

  it("is atomic: a failure while creating related rows leaves no partial account", async () => {
    const email = newEmail();
    await expect(
      prisma.user.create({
        data: {
          email, passwordHash: "x",
          profile: { create: { displayName: "A" } },
          character: { create: { characterName: "B", totalXp: -1 } }, // violates CHECK (total_xp >= 0)
          streak: { create: {} },
        },
      }),
    ).rejects.toThrow();
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await prisma.profile.count({ where: { displayName: "A", user: { email } } })).toBe(0);
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await request(app).post("/api/v1/auth/register").set("Content-Type", "application/json").send("{bad");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });
});

describe("POST /auth/login", () => {
  it("web: returns a verifiable access token and an HttpOnly cookie, not a body refresh token", async () => {
    const { email } = await register();
    const res = await webLogin(email);
    expect(res.status).toBe(200);
    const claims = await verifyAccessToken(res.body.data.accessToken);
    expect(claims.userId).toBe(res.body.data.user.id);
    expect(res.body.data.refreshToken).toBeUndefined();
    const cookie = cookieOf(res)!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash/);
  });

  it("mobile: returns the refresh token in the body and sets no cookie", async () => {
    const { email } = await register();
    const res = await mobileLogin(email);
    expect(res.status).toBe(200);
    expect(res.body.data.refreshToken).toHaveLength(43);
    expect(cookieOf(res)).toBeUndefined();
  });

  it("stores only the hash of the refresh token", async () => {
    const { email } = await register();
    const res = await mobileLogin(email);
    const raw: string = res.body.data.refreshToken;
    const rows = await prisma.refreshToken.findMany({ where: { user: { email } } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(hashRefreshToken(raw));
    expect(rows[0]!.tokenHash).not.toBe(raw);
  });

  it("gives identical answers for a wrong password and an unknown email", async () => {
    const { email } = await register();
    const wrong = await mobileLogin(email, "Wrong-Password-1");
    const unknown = await mobileLogin(`nobody-${randomUUID()}@example.test`);
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("web login without the CSRF headers is rejected", async () => {
    const { email } = await register();
    const noHeader = await request(app).post("/api/v1/auth/login").send({ email, password: PASSWORD });
    expect(noHeader.status).toBe(403);
    const badOrigin = await request(app).post("/api/v1/auth/login").set({ ...WEB, Origin: "https://evil.example" }).send({ email, password: PASSWORD });
    expect(badOrigin.status).toBe(403);
  });
});

describe("POST /auth/refresh", () => {
  it("rotates the token: new pair works, old token is rejected and the family is revoked on reuse", async () => {
    const { email } = await register();
    const t0: string = (await mobileLogin(email)).body.data.refreshToken;

    const r1 = await refreshMobile(t0);
    expect(r1.status).toBe(200);
    const t1: string = r1.body.data.refreshToken;
    expect(t1).not.toBe(t0);
    expect((await verifyAccessToken(r1.body.data.accessToken)).userId).toBe(r1.body.data.user.id);

    const reuse = await refreshMobile(t0);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe("REFRESH_TOKEN_REUSED");

    // Theft response: the legitimately rotated token is dead too.
    expect((await refreshMobile(t1)).status).toBe(401);
  });

  it("web: refreshes from the cookie and rotates the cookie", async () => {
    const { email } = await register();
    const login = await webLogin(email);
    const c0 = cookieValue(login);
    const res = await request(app).post("/api/v1/auth/refresh").set(WEB).set("Cookie", `hr_refresh=${c0}`).send();
    expect(res.status).toBe(200);
    expect(cookieValue(res)).not.toBe(c0);
    expect(res.body.data.refreshToken).toBeUndefined();
  });

  it("web refresh without CSRF protections is rejected even with a valid cookie", async () => {
    const { email } = await register();
    const c0 = cookieValue(await webLogin(email));
    const res = await request(app).post("/api/v1/auth/refresh").set("Cookie", `hr_refresh=${c0}`).send();
    expect(res.status).toBe(403);
  });

  it("a mobile client cannot be refreshed through a cookie", async () => {
    const { email } = await register();
    const c0 = cookieValue(await webLogin(email));
    const res = await request(app).post("/api/v1/auth/refresh").set(MOBILE).set("Cookie", `hr_refresh=${c0}`).send({});
    expect(res.status).toBe(401);
  });

  it("rejects an expired refresh token", async () => {
    const { email } = await register();
    const t: string = (await mobileLogin(email)).body.data.refreshToken;
    await prisma.refreshToken.update({ where: { tokenHash: hashRefreshToken(t) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await refreshMobile(t);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("rejects unknown and missing tokens", async () => {
    expect((await refreshMobile("x".repeat(43))).status).toBe(401);
    expect((await request(app).post("/api/v1/auth/refresh").set(MOBILE).send({})).status).toBe(401);
  });

  it("two simultaneous refreshes with the same token: exactly one succeeds", async () => {
    const { email } = await register();
    const t: string = (await mobileLogin(email)).body.data.refreshToken;
    const results = await Promise.all([refreshMobile(t), refreshMobile(t)]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 401)).toHaveLength(1);
  });
});

describe("logout and revocation", () => {
  it("mobile logout revokes the refresh token", async () => {
    const { email } = await register();
    const t: string = (await mobileLogin(email)).body.data.refreshToken;
    const out = await request(app).post("/api/v1/auth/logout").set(MOBILE).send({ refreshToken: t });
    expect(out.status).toBe(200);
    expect(out.body.data).toEqual({ loggedOut: true });
    const row = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashRefreshToken(t) } });
    expect(row.revokedAt).not.toBeNull();
    const again = await refreshMobile(t);
    expect(again.status).toBe(401);
    expect(again.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("web logout revokes the token and clears the cookie", async () => {
    const { email } = await register();
    const c0 = cookieValue(await webLogin(email));
    const out = await request(app).post("/api/v1/auth/logout").set(WEB).set("Cookie", `hr_refresh=${c0}`).send();
    expect(out.status).toBe(200);
    expect(cookieOf(out)).toMatch(/hr_refresh=;/);
    const res = await request(app).post("/api/v1/auth/refresh").set(WEB).set("Cookie", `hr_refresh=${c0}`).send();
    expect(res.status).toBe(401);
  });

  it("logout is idempotent and does not need a token", async () => {
    const res = await request(app).post("/api/v1/auth/logout").set(MOBILE).send({});
    expect(res.status).toBe(200);
  });

  it("logout-all revokes every session of the caller only", async () => {
    const a = await register();
    const b = await register();
    const a1 = (await mobileLogin(a.email)).body.data;
    const a2 = (await mobileLogin(a.email)).body.data;
    const b1 = (await mobileLogin(b.email)).body.data;
    const out = await request(app).post("/api/v1/auth/logout-all").set(MOBILE).set("Authorization", `Bearer ${a1.accessToken}`);
    expect(out.status).toBe(200);
    expect(out.body.data.revokedSessions).toBe(2);
    expect((await refreshMobile(a1.refreshToken)).status).toBe(401);
    expect((await refreshMobile(a2.refreshToken)).status).toBe(401);
    expect((await refreshMobile(b1.refreshToken)).status).toBe(200);
    expect((await request(app).post("/api/v1/auth/logout-all").set(MOBILE)).status).toBe(401);
  });
});

describe("GET /users/me and authorization", () => {
  it("rejects requests without a token or with a malformed header", async () => {
    expect((await me()).status).toBe(401);
    expect((await request(app).get("/api/v1/users/me").set("Authorization", "Token abc")).status).toBe(401);
    expect((await me("not.a.jwt")).status).toBe(401);
  });

  it("rejects expired, wrongly-signed and wrong-audience tokens", async () => {
    const { res } = await register();
    const id: string = res.body.data.user.id;
    const expired = (await signAccessToken(id, new Date(Date.now() - 3600_000))).token;
    expect((await me(expired)).status).toBe(401);

    const forge = (secret: string, aud: string) =>
      new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(id).setIssuer(env.JWT_ISSUER).setAudience(aud)
        .setIssuedAt().setExpirationTime("5m").sign(new TextEncoder().encode(secret));
    expect((await me(await forge("x".repeat(40), env.JWT_AUDIENCE))).status).toBe(401);
    expect((await me(await forge(env.JWT_ACCESS_SECRET, "someone-else"))).status).toBe(401);
    expect((await me((await forge(env.JWT_ACCESS_SECRET, env.JWT_AUDIENCE)))).status).toBe(200);
  });

  it("returns only the caller's own data, with no secrets", async () => {
    const a = await register(undefined, { displayName: "Alice", characterName: "Alice Hero" });
    const b = await register(undefined, { displayName: "Bobby", characterName: "Bobby Hero" });
    const tokenA = (await mobileLogin(a.email)).body.data.accessToken;
    const tokenB = (await mobileLogin(b.email)).body.data.accessToken;
    const ra = await me(tokenA);
    const rb = await me(tokenB);
    expect(ra.body.data.email).toBe(a.email);
    expect(ra.body.data.displayName).toBe("Alice");
    expect(rb.body.data.email).toBe(b.email);
    expect(Object.keys(ra.body.data).sort()).toEqual([
      "character", "createdAt", "dailyStreakTarget", "displayName", "email", "emailVerifiedAt", "id", "theme", "timezone",
    ]);
    expect(JSON.stringify(ra.body)).not.toMatch(/passwordHash|tokenHash|argon2/);
  });

  it("cannot be tricked into another identity via body, query or headers", async () => {
    const a = await register();
    const b = await register();
    const tokenA = (await mobileLogin(a.email)).body.data.accessToken;
    const idB: string = (await prisma.user.findUniqueOrThrow({ where: { email: b.email } })).id;
    const res = await request(app).get(`/api/v1/users/me?userId=${idB}`)
      .set("Authorization", `Bearer ${tokenA}`).set("X-User-Id", idB).send({ userId: idB });
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(a.email);
  });

  it("returns 401 for a valid token whose account was deleted", async () => {
    const { res, email } = await register();
    const token = (await signAccessToken(res.body.data.user.id)).token;
    await prisma.user.delete({ where: { email } });
    expect((await me(token)).status).toBe(401);
  });
});

describe("error handling and rate limiting", () => {
  it("does not leak internals on unknown routes", async () => {
    const res = await request(app).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  it("rate-limits login attempts", async () => {
    const limited = createApp({ rateLimits: { register: roomy, refresh: roomy, login: { windowMs: 60_000, limit: 3 } } });
    const attempt = () => request(limited).post("/api/v1/auth/login").set(MOBILE).send({ email: "a@example.test", password: "whatever-1" });
    for (let i = 0; i < 3; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
  });

  it("rate-limits registration and refresh", async () => {
    const limited = createApp({ rateLimits: { login: roomy, register: { windowMs: 60_000, limit: 1 }, refresh: { windowMs: 60_000, limit: 1 } } });
    await request(limited).post("/api/v1/auth/register").send({});
    expect((await request(limited).post("/api/v1/auth/register").send({})).status).toBe(429);
    await request(limited).post("/api/v1/auth/refresh").set(MOBILE).send({});
    expect((await request(limited).post("/api/v1/auth/refresh").set(MOBILE).send({})).status).toBe(429);
  });
});
