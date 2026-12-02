import { z } from "zod";
import type { QuestCategory, QuestType } from "./constants";
import type { StreakSummaryDto } from "./streaks";
import type { AchievementDto } from "./achievements";

export const DEFAULT_STATISTICS_DAYS = 30;
export const MAX_STATISTICS_DAYS = 366;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Not a real calendar date");

const validateDateRange = (
  v: { from?: string; to?: string },
  ctx: z.RefinementCtx,
) => {
  if (v.from && v.to) {
    if (v.from > v.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["from"],
        message: "'from' must be on or before 'to'",
      });
      return;
    }
    const fromMs = Date.parse(`${v.from}T00:00:00Z`);
    const toMs = Date.parse(`${v.to}T00:00:00Z`);
    const days = Math.round((toMs - fromMs) / 86_400_000) + 1;
    if (days > MAX_STATISTICS_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: `Range cannot exceed ${MAX_STATISTICS_DAYS} days`,
      });
    }
  }
};

export const statisticsRangeQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .strict()
  .superRefine(validateDateRange);
export type StatisticsRangeQuery = z.infer<typeof statisticsRangeQuerySchema>;

export const EXPERIENCE_GRANULARITIES = ["daily", "weekly"] as const;
export type ExperienceGranularity = (typeof EXPERIENCE_GRANULARITIES)[number];

export const statisticsExperienceQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    granularity: z.enum(EXPERIENCE_GRANULARITIES).default("daily"),
  })
  .strict()
  .superRefine(validateDateRange);
export type StatisticsExperienceQuery = z.infer<typeof statisticsExperienceQuerySchema>;

// ───── Response DTOs ─────

export interface CharacterStatisticsDto {
  level: number;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpRemainingToNextLevel: number;
  progressPercentage: number;
}

export interface TodayDailyProgressDto {
  completed: number;
  scheduled: number;
  completionRate: number | null;
}

export type QuestTypeCountsDto = Record<QuestType, number>;
export type QuestCategoryCountsDto = Record<QuestCategory, number>;

export interface QuestStatisticsDto {
  activeCount: number;
  archivedCount: number;
  totalCompleted: number;
  byType: QuestTypeCountsDto;
  byCategory: QuestCategoryCountsDto;
  todayDailyProgress: TodayDailyProgressDto;
}

export interface XpSummaryDto {
  today: number;
  thisWeek: number;
  thisMonth: number;
  total: number;
}

export interface XpSeriesPointDto {
  periodStart: string;
  xp: number;
}

export interface ExperienceStatisticsDto {
  from: string;
  to: string;
  granularity: ExperienceGranularity;
  totalXpInRange: number;
  series: XpSeriesPointDto[];
}

export interface ActivityDayDto {
  localDate: string;
  questsCompleted: number;
  xpEarned: number;
  dailyQuestsCompleted: number;
  dailyTarget: number;
  isQualified: boolean;
}

export interface ActivityStatisticsDto {
  from: string;
  to: string;
  qualifiedDays: number;
  totalDays: number;
  qualificationRate: number;
  days: ActivityDayDto[];
}

export interface AchievementSummaryDto {
  total: number;
  unlocked: number;
  locked: number;
  recentUnlocked: AchievementDto[];
}

export interface OverviewStatisticsDto {
  character: CharacterStatisticsDto;
  streak: StreakSummaryDto;
  xp: XpSummaryDto;
  quests: QuestStatisticsDto;
  achievements: AchievementSummaryDto;
}
