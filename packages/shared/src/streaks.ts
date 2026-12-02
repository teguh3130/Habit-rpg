import { z } from "zod";

export const DEFAULT_STREAK_HISTORY_DAYS = 30;
export const MAX_STREAK_HISTORY_DAYS = 366;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Not a real calendar date");

export const streakHistoryQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.from && v.to) {
      if (v.from > v.to) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["from"], message: "'from' must be on or before 'to'" });
        return;
      }
      const fromMs = Date.parse(`${v.from}T00:00:00Z`);
      const toMs = Date.parse(`${v.to}T00:00:00Z`);
      const days = Math.round((toMs - fromMs) / 86_400_000) + 1;
      if (days > MAX_STREAK_HISTORY_DAYS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["to"],
          message: `Range cannot exceed ${MAX_STREAK_HISTORY_DAYS} days`,
        });
      }
    }
  });
export type StreakHistoryQuery = z.infer<typeof streakHistoryQuerySchema>;

export interface StreakDayDto {
  localDate: string;
  completedDailyQuests: number;
  requiredDailyQuests: number;
  isQualified: boolean;
}

export interface StreakSummaryDto {
  currentStreak: number;
  bestStreak: number;
  dailyStreakTarget: number;
  lastQualifiedDate: string | null;
  today: StreakDayDto;
}

export interface StreakHistoryDto {
  from: string;
  to: string;
  items: StreakDayDto[];
}
