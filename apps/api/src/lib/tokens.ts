import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";

const key = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const ALG = "HS256";

export interface AccessClaims { userId: string }

export async function signAccessToken(userId: string, now = new Date()) {
  const expiresAt = new Date(now.getTime() + env.ACCESS_TOKEN_TTL_MIN * 60_000);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: ALG, typ: "JWT" })
    .setSubject(userId)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(key);
  return { token, expiresAt };
}

/** Throws on bad signature, wrong issuer/audience, expiry, or wrong algorithm. */
export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, key, {
    algorithms: [ALG], issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, requiredClaims: ["sub", "exp"],
  });
  return { userId: payload.sub as string };
}

/** 256 bits from the OS CSPRNG, URL-safe. */
export const generateRefreshToken = () => randomBytes(32).toString("base64url");

/** Refresh tokens are high-entropy, so a fast hash is appropriate (and allows indexed lookup). */
export const hashRefreshToken = (token: string) => createHash("sha256").update(token).digest("hex");
