import { Prisma } from "@prisma/client";
import type { RegisterInput, SessionDto } from "@habit-rpg/shared";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/db.js";
import { conflict, unauthorized } from "../../lib/errors.js";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../../lib/password.js";
import { generateRefreshToken, hashRefreshToken, signAccessToken } from "../../lib/tokens.js";
import { unlockCosmeticsForLevelTx } from "../cosmetics/cosmetic.service.js";
import { toUserDto, userDtoInclude } from "../users/user.dto.js";

const refreshExpiry = (now = new Date()) => new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

export async function registerUser(input: RegisterInput) {
  const passwordHash = await hashPassword(input.password);
  try {
    // One transaction: User, Profile, Character, UserStreak, and starter (level 1) cosmetics.
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          profile: {
            create: {
              displayName: input.displayName,
              timezone: input.timezone ?? "UTC",
              dailyStreakTarget: 3,
              theme: "DARK_FANTASY",
            },
          },
          character: { create: { characterName: input.characterName, totalXp: 0 } },
          streak: { create: {} },
        },
        include: userDtoInclude,
      });
      await unlockCosmeticsForLevelTx(tx, {
        userId: created.id,
        level: 1,
        createNotifications: false,
      });
      return created;
    });
    return toUserDto(user);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      // Generic wording; see docs/API.md for the (unavoidable) enumeration trade-off on register.
      throw conflict("This email cannot be used for registration", "EMAIL_UNAVAILABLE");
    }
    throw e;
  }
}

/** Creates a refresh-token row (hash only) and returns the raw token exactly once. */
async function issueRefreshToken(userId: string, familyId?: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const token = generateRefreshToken();
  await db.refreshToken.create({
    data: { userId, tokenHash: hashRefreshToken(token), expiresAt: refreshExpiry(), ...(familyId ? { familyId } : {}) },
  });
  return token;
}

async function buildSession(userId: string, refreshToken: string, includeRefresh: boolean): Promise<SessionDto> {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: userDtoInclude });
  if (!user) throw unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");
  const access = await signAccessToken(userId);
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    ...(includeRefresh ? { refreshToken } : {}),
    user: toUserDto(user),
  };
}

export async function login(email: string, password: string, includeRefresh: boolean) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
  if (!user) {
    await burnPasswordCheck(password); // equalise timing with the "wrong password" path
    throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }
  const refreshToken = await issueRefreshToken(user.id);
  return { session: await buildSession(user.id, refreshToken, includeRefresh), refreshToken };
}

const revokeFamily = (familyId: string, now = new Date()) =>
  prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: now } });

export async function refresh(rawToken: string, includeRefresh: boolean) {
  const now = new Date();
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(rawToken) } });
  if (!row) throw unauthorized("Invalid refresh token", "INVALID_REFRESH_TOKEN");

  // An already-rotated token coming back means it was copied: kill the whole session family.
  if (row.rotatedAt) {
    await revokeFamily(row.familyId, now);
    throw unauthorized("Refresh token reuse detected; please sign in again", "REFRESH_TOKEN_REUSED");
  }
  if (row.revokedAt) throw unauthorized("Refresh token revoked", "INVALID_REFRESH_TOKEN");
  if (row.expiresAt <= now) throw unauthorized("Refresh token expired", "INVALID_REFRESH_TOKEN");

  const next = await prisma.$transaction(async (tx) => {
    // Atomic compare-and-set: of two concurrent refreshes with the same token, only one gets count=1.
    const claimed = await tx.refreshToken.updateMany({
      where: { id: row.id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: now },
    });
    if (claimed.count !== 1) return null;
    return issueRefreshToken(row.userId, row.familyId, tx);
  });
  if (!next) {
    await revokeFamily(row.familyId, now);
    throw unauthorized("Refresh token reuse detected; please sign in again", "REFRESH_TOKEN_REUSED");
  }
  return { session: await buildSession(row.userId, next, includeRefresh), refreshToken: next };
}

/** Ends one session (all tokens in the token's family). Unknown tokens are ignored: logout is idempotent. */
export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(rawToken) } });
  if (row) await revokeFamily(row.familyId);
}

export async function logoutAll(userId: string) {
  const { count } = await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  return count;
}
