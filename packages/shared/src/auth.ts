import { z } from "zod";

export const CLIENT_PLATFORM_HEADER = "x-client-platform";
export const CLIENT_PLATFORMS = ["web", "mobile"] as const;
export type ClientPlatform = (typeof CLIENT_PLATFORMS)[number];

export const THEMES = ["dark-fantasy", "light-fantasy", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const themeSchema = z.enum(THEMES);

let knownZones: Set<string> | undefined;
/**
 * Accepts only real IANA names (e.g. Asia/Jakarta) or UTC. `Intl.DateTimeFormat` alone is too lenient:
 * it also accepts offsets like "+07:00" and case variants, so we check against the runtime's zone list.
 */
export const isValidTimeZone = (tz: string): boolean => {
  if (tz === "UTC") return true;
  if (typeof Intl.supportedValuesOf === "function") {
    knownZones ??= new Set(Intl.supportedValuesOf("timeZone"));
    return knownZones.has(tz);
  }
  // Runtimes without the zone list (e.g. some mobile engines): strict shape check + Intl construction.
  if (!/^[A-Z][A-Za-z_]+(\/[A-Za-z_]+([+-]?[0-9]+)?)+$/.test(tz)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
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

export const nameSchema = (label: string) =>
  z.string().trim().min(2, `${label} must be at least 2 characters`).max(40, `${label} must be at most 40 characters`)
    .regex(/^[^\p{C}]+$/u, `${label} contains invalid characters`);

export const timezoneSchema = z.string().max(64).refine(isValidTimeZone, "Unknown IANA timezone (e.g. Asia/Jakarta)");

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
export interface CharacterDto {
  id: string;
  characterName: string;
  avatarId: string | null;
  frameId: string | null;
  titleId: string | null;
  badgeId: string | null;
  decorationId: string | null;
  totalXp: number;
  level: number;
  /** XP earned inside the current level. */
  currentLevelXp: number;
  /** XP needed to complete the current level (100 x level). */
  nextLevelXp: number;
  /** currentLevelXp / nextLevelXp in [0, 1). */
  progressToNextLevel: number;
}

export interface UserDto {
  id: string;
  email: string;
  emailVerifiedAt: string | null;
  displayName: string;
  timezone: string;
  dailyStreakTarget: number;
  theme: Theme;
  character: CharacterDto | null;
  createdAt: string;
}
export interface SessionDto {
  accessToken: string;
  accessTokenExpiresAt: string;
  /** Present only for platform=mobile. Web receives it as an HttpOnly cookie instead. */
  refreshToken?: string;
  user: UserDto;
}
