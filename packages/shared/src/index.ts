import { z } from "zod";

export const QUEST_CATEGORIES = ["LEARNING","HEALTH_FITNESS","CREATIVITY","READING","PRODUCTIVITY","PERSONAL_DEVELOPMENT"] as const;
export type QuestCategory = (typeof QUEST_CATEGORIES)[number];
export const QUEST_TYPES = ["DAILY","WEEKLY","MAIN"] as const;
export type QuestType = (typeof QUEST_TYPES)[number];

export const DEFAULT_DAILY_STREAK_TARGET = 3;

/** XP needed to go from `level` to `level + 1`. */
export const xpForNextLevel = (level: number): number => 100 * level;

/** Derive level state from total XP (single source of truth for progression). */
export function levelFromTotalXp(totalXp: number) {
  let level = 1, remaining = Math.max(0, Math.floor(totalXp));
  while (remaining >= xpForNextLevel(level)) { remaining -= xpForNextLevel(level); level++; }
  return { level, xpIntoLevel: remaining, xpForNext: xpForNextLevel(level) };
}

export type ApiSuccess<T> = { success: true; data: T };
export type ApiFailure = { success: false; error: { code: string; message: string; details?: unknown } };
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export const healthSchema = z.object({ status: z.literal("ok"), service: z.string(), time: z.string() });
export type Health = z.infer<typeof healthSchema>;

export * from "./auth";
