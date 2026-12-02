import { z, ZodError } from "zod";
import { QUEST_CATEGORIES, QUEST_TYPES, type QuestCategory, type QuestType } from "./constants";
import { nameSchema, themeSchema, timezoneSchema } from "./auth";
import type { StreakSummaryDto } from "./streaks";
import type { UnlockedAchievementDto } from "./achievements";
import type { UnlockedCosmeticDto } from "./cosmetics";

// ───── limits (documented in docs/API.md) ─────
export const QUEST_TITLE_MAX = 80;
export const QUEST_DESCRIPTION_MAX = 500;
export const QUEST_XP_MIN = 1;
export const QUEST_XP_MAX = 500;
export const DAILY_STREAK_TARGET_MAX = 20;
export const MAX_ACTIVE_QUESTS_PER_USER = 200;
export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 50;

export const questCategorySchema = z.enum(QUEST_CATEGORIES);
export const questTypeSchema = z.enum(QUEST_TYPES);

// ───── profile & character ─────
export const updateProfileSchema = z.object({
  displayName: nameSchema("Display name").optional(),
  timezone: timezoneSchema.optional(),
  dailyStreakTarget: z.number().int().min(1).max(DAILY_STREAK_TARGET_MAX).optional(),
  theme: themeSchema.optional(),
}).strict().refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const updateCharacterSchema = z.object({
  characterName: nameSchema("Character name").optional(),
  avatarId: z.string().trim().min(1).max(64).nullable().optional(),
}).strict().refine((v) => Object.keys(v).length > 0, "Provide at least one field to update");
export type UpdateCharacterInput = z.infer<typeof updateCharacterSchema>;

// ───── schedules: shape depends on quest type ─────
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}, "Not a real calendar date");

export const dailyScheduleSchema = z.object({
  /** ISO weekdays the quest is available: 1 = Monday ... 7 = Sunday. Omitted = every day. */
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7).refine((a) => new Set(a).size === a.length, "Duplicate days").optional(),
}).strict();
export const weeklyScheduleSchema = z.object({
  /** First day of the quest's week: 1 = Monday (default) ... 7 = Sunday. */
  weekStartsOn: z.number().int().min(1).max(7).optional(),
}).strict();
export const mainScheduleSchema = z.object({
  /** Optional target date, YYYY-MM-DD. */
  dueDate: isoDate.optional(),
}).strict();

const scheduleSchemas = { DAILY: dailyScheduleSchema, WEEKLY: weeklyScheduleSchema, MAIN: mainScheduleSchema } as const;

/** Returns a normalised schedule (null = none) or throws a ZodError that matches the quest type. */
export function parseSchedule(type: QuestType, schedule: unknown): Record<string, unknown> | null {
  if (schedule === undefined || schedule === null) return null;
  const result = scheduleSchemas[type].safeParse(schedule);
  if (!result.success) {
    throw new ZodError(result.error.issues.map((i) => ({ ...i, path: ["schedule", ...i.path] })));
  }
  const parsed = result.data as Record<string, unknown>;
  return Object.keys(parsed).length ? parsed : null;
}

const base = {
  title: z.string().trim().min(1, "Title is required").max(QUEST_TITLE_MAX),
  description: z.string().trim().max(QUEST_DESCRIPTION_MAX).default(""),
  category: questCategorySchema,
  xpReward: z.number().int().min(QUEST_XP_MIN).max(QUEST_XP_MAX),
  questType: questTypeSchema,
  schedule: z.unknown().optional(),
};

const withScheduleCheck = <T extends z.ZodTypeAny>(s: T) =>
  s.superRefine((v: { questType?: QuestType; schedule?: unknown }, ctx) => {
    if (v.questType === undefined || v.schedule === undefined || v.schedule === null) return;
    const r = scheduleSchemas[v.questType].safeParse(v.schedule);
    if (!r.success) for (const i of r.error.issues) ctx.addIssue({ ...i, path: ["schedule", ...i.path] });
  });

/** Custom quest: every field supplied by the user. */
export const createCustomQuestSchema = withScheduleCheck(z.object(base).strict());
/** Built-in quest: content is copied from the template; the user may only add a schedule. */
export const createFromTemplateSchema = z.object({
  templateId: z.string().uuid(),
  schedule: z.unknown().optional(),
}).strict();

export const updateQuestSchema = withScheduleCheck(
  z.object({
    title: base.title,
    description: z.string().trim().max(QUEST_DESCRIPTION_MAX),
    category: base.category,
    xpReward: base.xpReward,
    questType: base.questType,
    schedule: z.unknown().optional(),
    isActive: z.boolean(),
  }).partial().strict().refine((v) => Object.keys(v).length > 0, "Provide at least one field to update"),
);
export type CreateCustomQuestInput = z.infer<typeof createCustomQuestSchema>;
export type CreateFromTemplateInput = z.infer<typeof createFromTemplateSchema>;
export type UpdateQuestInput = z.infer<typeof updateQuestSchema>;

// ───── list queries ─────
const page = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
};
const search = z.string().trim().min(1).max(QUEST_TITLE_MAX).optional();

export const QUEST_STATUS_FILTERS = ["active", "inactive", "archived", "all"] as const;
export type QuestStatusFilter = (typeof QUEST_STATUS_FILTERS)[number];

export const listQuestsQuerySchema = z.object({
  status: z.enum(QUEST_STATUS_FILTERS).default("active"),
  questType: questTypeSchema.optional(),
  category: questCategorySchema.optional(),
  q: search,
  ...page,
});
export type ListQuestsQuery = z.infer<typeof listQuestsQuerySchema>;

export const listTemplatesQuerySchema = z.object({
  questType: questTypeSchema.optional(),
  category: questCategorySchema.optional(),
  q: search,
  ...page,
});
export type ListTemplatesQuery = z.infer<typeof listTemplatesQuerySchema>;

export const idParamSchema = z.object({ id: z.string().uuid() });

export const completeQuestBodySchema = z.object({}).strict().default({});

// ───── response shapes ─────
export interface Paginated<T> { items: T[]; page: number; pageSize: number; total: number; totalPages: number }

export interface QuestTemplateDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: QuestCategory;
  questType: QuestType;
  defaultXp: number;
}

export interface QuestDto {
  id: string;
  templateId: string | null;
  /** true when created from a built-in template (content was copied, not linked). */
  isBuiltIn: boolean;
  title: string;
  description: string;
  category: QuestCategory;
  questType: QuestType;
  xpReward: number;
  schedule: Record<string, unknown> | null;
  isActive: boolean;
  archivedAt: string | null;
  /** Number of completions recorded; > 0 locks category and questType. */
  completionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuestCompletionDto {
  id: string;
  questId: string;
  periodKey: string;
  localDate: string;
  completedAt: string;
  xpAwarded: number;
}

export interface XpAwardResultDto {
  awarded: number;
  totalXp: number;
  level: number;
  previousLevel: number;
  leveledUp: boolean;
  currentLevelXp: number;
  nextLevelXp: number;
  progressToNextLevel: number;
}

export interface CompleteQuestResultDto {
  quest: QuestDto;
  completion: QuestCompletionDto;
  xp: XpAwardResultDto;
  /** Included only when the completed quest is DAILY. */
  streak?: StreakSummaryDto;
  unlockedAchievements?: UnlockedAchievementDto[];
  unlockedCosmetics?: UnlockedCosmeticDto[];
}
