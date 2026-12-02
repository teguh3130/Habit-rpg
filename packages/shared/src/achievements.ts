import type { QuestCategory } from "./constants";

export const ACHIEVEMENT_CONDITION_TYPES = [
  "TOTAL_QUESTS_COMPLETED",
  "LEVEL_REACHED",
  "STREAK_DAYS",
  "CATEGORY_QUESTS_COMPLETED",
] as const;
export type AchievementConditionType = (typeof ACHIEVEMENT_CONDITION_TYPES)[number];

export interface AchievementProgressDto {
  current: number;
  target: number;
}

export interface AchievementDto {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  conditionType: AchievementConditionType;
  conditionValue: number;
  conditionCategory: QuestCategory | null;
  unlocked: boolean;
  unlockedAt: string | null;
  progress: AchievementProgressDto;
}

export interface UnlockedAchievementDto {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  unlockedAt: string;
}
