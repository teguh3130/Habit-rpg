import { z } from "zod";

export const CLIENT_PLATFORM_HEADER = "x-client-platform";
export const CLIENT_PLATFORMS = ["web", "mobile"] as const;
export type ClientPlatform = (typeof CLIENT_PLATFORMS)[number];

export const THEMES = ["DARK_FANTASY", "LIGHT_FANTASY", "SYSTEM"] as const;
export type Theme = (typeof THEMES)[number];

const isValidTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address");

/** 10-128 chars with at least one letter and one digit. Length matters most; max stops hashing abuse. */
export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/[0-9]/, "Password must contain a digit");

const nameSchema = (label: string) =>
  z.string().trim().min(2, `${label} must be at least 2 characters`).max(40, `${label} must be at most 40 characters`)
    .regex(/^[^\p{C}]+$/u, `${label} contains invalid characters`);

export const timezoneSchema = z.string().max(64).refine(isValidTimeZone, "Unknown IANA timezone");

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: nameSchema("Display name"),
  characterName: nameSchema("Character name"),
  timezone: timezoneSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  // No complexity rules on login: never reveal the policy against existing accounts.
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Mobile sends the token in the body; web uses the HttpOnly cookie, so the body is optional. */
export const refreshBodySchema = z.object({ refreshToken: z.string().min(20).max(512).optional() }).default({});
export type RefreshBody = z.infer<typeof refreshBodySchema>;

// ───── response shapes ─────
export interface AuthUserDto {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  createdAt: string;
  profile: { displayName: string; timezone: string; dailyStreakTarget: number; theme: Theme } | null;
  character: { characterName: string; avatarId: string | null; totalXp: number; level: number; xpIntoLevel: number; xpForNextLevel: number } | null;
}

export interface SessionDto {
  accessToken: string;
  accessTokenExpiresAt: string;
  /** Present only for platform=mobile. Web receives it as an HttpOnly cookie instead. */
  refreshToken?: string;
  user: AuthUserDto;
}
