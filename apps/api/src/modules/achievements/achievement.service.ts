import type { Prisma, QuestCategory } from "@prisma/client";
import {
  levelFromTotalXp,
  type AchievementDto,
  type UnlockedAchievementDto,
} from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";

export interface EvaluateAchievementsInput {
  userId: string;
  level: number;
  /** Best/current streak days if already computed in this transaction; loaded if omitted. */
  streakDays?: number;
  now?: Date;
}

/**
 * Evaluates all active achievements not yet unlocked by `userId` inside an existing transaction.
 * Uses `createManyAndReturn({ skipDuplicates: true })` on `(userId, achievementId)` so concurrent
 * requests never produce duplicate unlocks or duplicate notifications.
 */
export async function evaluateAchievementsTx(
  tx: Prisma.TransactionClient,
  input: EvaluateAchievementsInput,
): Promise<UnlockedAchievementDto[]> {
  const now = input.now ?? new Date();
  const candidates = await tx.achievement.findMany({
    where: {
      isActive: true,
      unlocks: { none: { userId: input.userId } },
    },
    orderBy: { code: "asc" },
  });
  if (candidates.length === 0) return [];

  const needsTotal = candidates.some((a) => a.conditionType === "TOTAL_QUESTS_COMPLETED");
  const needsStreak =
    input.streakDays === undefined && candidates.some((a) => a.conditionType === "STREAK_DAYS");
  const categoriesNeeded = [
    ...new Set(
      candidates
        .filter((a) => a.conditionType === "CATEGORY_QUESTS_COMPLETED" && a.conditionCategory)
        .map((a) => a.conditionCategory as QuestCategory),
    ),
  ];

  const [totalCompletions, userStreak, categoryCounts] = await Promise.all([
    needsTotal ? tx.questCompletion.count({ where: { userId: input.userId } }) : Promise.resolve(0),
    needsStreak
      ? tx.userStreak.findUnique({ where: { userId: input.userId }, select: { bestStreak: true, currentStreak: true } })
      : Promise.resolve(null),
    Promise.all(
      categoriesNeeded.map(async (cat) => {
        const count = await tx.questCompletion.count({
          where: { userId: input.userId, quest: { category: cat } },
        });
        return [cat, count] as const;
      }),
    ),
  ]);

  const categoryMap = new Map<QuestCategory, number>(categoryCounts);
  const streakDays = input.streakDays ?? Math.max(userStreak?.bestStreak ?? 0, userStreak?.currentStreak ?? 0);

  const qualifying = candidates.filter((a) => {
    switch (a.conditionType) {
      case "TOTAL_QUESTS_COMPLETED":
        return totalCompletions >= a.conditionValue;
      case "LEVEL_REACHED":
        return input.level >= a.conditionValue;
      case "STREAK_DAYS":
        return streakDays >= a.conditionValue;
      case "CATEGORY_QUESTS_COMPLETED":
        return a.conditionCategory ? (categoryMap.get(a.conditionCategory) ?? 0) >= a.conditionValue : false;
    }
  });

  if (qualifying.length === 0) return [];

  const inserted = await tx.userAchievement.createManyAndReturn({
    data: qualifying.map((a) => ({
      userId: input.userId,
      achievementId: a.id,
      unlockedAt: now,
    })),
    skipDuplicates: true,
  });
  if (inserted.length === 0) return [];

  const byId = new Map(qualifying.map((a) => [a.id, a]));
  const newlyUnlocked = inserted
    .map((row) => {
      const ach = byId.get(row.achievementId);
      if (!ach) return null;
      return {
        id: ach.id,
        code: ach.code,
        name: ach.name,
        description: ach.description,
        icon: ach.icon,
        unlockedAt: row.unlockedAt.toISOString(),
      } satisfies UnlockedAchievementDto;
    })
    .filter((v): v is UnlockedAchievementDto => v !== null);

  if (newlyUnlocked.length > 0) {
    await tx.notification.createMany({
      data: newlyUnlocked.map((a) => ({
        userId: input.userId,
        type: "ACHIEVEMENT_UNLOCKED",
        title: `Achievement Unlocked: ${a.name}`,
        message: a.description,
        createdAt: now,
      })),
    });
  }

  return newlyUnlocked;
}

export async function listAchievements(userId: string): Promise<AchievementDto[]> {
  const [achievements, unlocks, character, userStreak, totalCompletions] = await Promise.all([
    prisma.achievement.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.userAchievement.findMany({ where: { userId } }),
    prisma.character.findUnique({ where: { userId }, select: { totalXp: true } }),
    prisma.userStreak.findUnique({ where: { userId }, select: { bestStreak: true, currentStreak: true } }),
    prisma.questCompletion.count({ where: { userId } }),
  ]);

  const categories = [
    ...new Set(
      achievements
        .filter((a) => a.conditionType === "CATEGORY_QUESTS_COMPLETED" && a.conditionCategory)
        .map((a) => a.conditionCategory as QuestCategory),
    ),
  ];
  const categoryCounts = new Map<QuestCategory, number>(
    await Promise.all(
      categories.map(async (cat) => [
        cat,
        await prisma.questCompletion.count({ where: { userId, quest: { category: cat } } }),
      ] as const),
    ),
  );

  const unlockMap = new Map(unlocks.map((u) => [u.achievementId, u]));
  const level = levelFromTotalXp(character?.totalXp ?? 0).level;
  const streakDays = Math.max(userStreak?.bestStreak ?? 0, userStreak?.currentStreak ?? 0);

  return achievements.map((a) => {
    const unlock = unlockMap.get(a.id);
    let rawCurrent = 0;
    if (a.conditionType === "TOTAL_QUESTS_COMPLETED") rawCurrent = totalCompletions;
    else if (a.conditionType === "LEVEL_REACHED") rawCurrent = level;
    else if (a.conditionType === "STREAK_DAYS") rawCurrent = streakDays;
    else if (a.conditionType === "CATEGORY_QUESTS_COMPLETED" && a.conditionCategory) {
      rawCurrent = categoryCounts.get(a.conditionCategory) ?? 0;
    }

    return {
      id: a.id,
      code: a.code,
      name: a.name,
      description: a.description,
      icon: a.icon,
      conditionType: a.conditionType,
      conditionValue: a.conditionValue,
      conditionCategory: a.conditionCategory,
      unlocked: Boolean(unlock),
      unlockedAt: unlock ? unlock.unlockedAt.toISOString() : null,
      progress: {
        current: Math.min(rawCurrent, a.conditionValue),
        target: a.conditionValue,
      },
    };
  });
}

export async function listMyAchievements(userId: string): Promise<AchievementDto[]> {
  const all = await listAchievements(userId);
  return all.filter((a) => a.unlocked);
}
