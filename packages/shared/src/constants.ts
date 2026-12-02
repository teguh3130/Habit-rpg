import { z } from "zod";

export const QUEST_CATEGORIES = ["LEARNING", "HEALTH_FITNESS", "CREATIVITY", "READING", "PRODUCTIVITY", "PERSONAL_DEVELOPMENT"] as const;
export type QuestCategory = (typeof QUEST_CATEGORIES)[number];

export const QUEST_TYPES = ["DAILY", "WEEKLY", "MAIN"] as const;
export type QuestType = (typeof QUEST_TYPES)[number];

export const QUEST_CATEGORY_LABELS: Record<QuestCategory, string> = {
  LEARNING: "Learning",
  HEALTH_FITNESS: "Health & Fitness",
  CREATIVITY: "Creativity",
  READING: "Reading",
  PRODUCTIVITY: "Productivity",
  PERSONAL_DEVELOPMENT: "Personal Development",
};

export const DEFAULT_DAILY_STREAK_TARGET = 3;

/** XP needed to go from `level` to `level + 1`. */
export const xpForNextLevel = (level: number): number => 100 * level;

/** Cumulative XP at which `level` begins: 100 * (1 + ... + (L-1)) = 50 * L * (L-1). Level 1 starts at 0. */
export const totalXpForLevel = (level: number): number => 50 * level * (level - 1);

export interface LevelState {
  level: number;
  /** XP earned inside the current level. */
  xpIntoLevel: number;
  /** XP span of the current level (what must be earned to leave it). */
  xpForNext: number;
  /** xpIntoLevel / xpForNext, in [0, 1). */
  progress: number;
}

/**
 * Derive level state from total XP (single source of truth for progression).
 * Closed form (O(1)) with an exact integer correction step. Invalid input (NaN, negative) counts as 0.
 */
export function levelFromTotalXp(totalXp: number): LevelState {
  const xp = Number.isFinite(totalXp) ? Math.max(0, Math.floor(totalXp)) : 0;
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2));
  while (totalXpForLevel(level) > xp) level--;
  while (totalXpForLevel(level + 1) <= xp) level++;
  const xpIntoLevel = xp - totalXpForLevel(level);
  const xpForNext = xpForNextLevel(level);
  return { level, xpIntoLevel, xpForNext, progress: xpIntoLevel / xpForNext };
}

export type ApiSuccess<T> = { success: true; data: T };
export type ApiFailure = { success: false; error: { code: string; message: string; details?: unknown } };
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const healthSchema = z.object({ status: z.literal("ok"), service: z.string(), time: z.string() });
export type Health = z.infer<typeof healthSchema>;
