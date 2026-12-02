import { Prisma } from "@prisma/client";
import type { CompleteQuestResultDto } from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { AppError, conflict, notFound } from "../../lib/errors.js";
import { resolveQuestPeriod } from "../../lib/questPeriod.js";
import { evaluateAchievementsTx } from "../achievements/achievement.service.js";
import { unlockCosmeticsForLevelTx } from "../cosmetics/cosmetic.service.js";
import { awardXpTx } from "../experience/experience.service.js";
import { recordDailyQuestCompletionTx } from "../streaks/streak.service.js";
import { questWithCountInclude, toQuestDto } from "./quest.dto.js";

/**
 * Completes a quest for the authenticated user and awards XP atomically.
 * Relies on the `(questId, periodKey)` unique constraint for race-safe idempotency.
 */
export async function completeQuest(
  userId: string,
  questId: string,
  now = new Date(),
): Promise<CompleteQuestResultDto> {
  return prisma.$transaction(async (tx) => {
    const quest = await tx.quest.findUnique({
      where: { id: questId },
      include: questWithCountInclude,
    });
    if (!quest || quest.userId !== userId) {
      throw notFound();
    }
    if (quest.archivedAt !== null) {
      throw conflict("Archived quests cannot be completed", "QUEST_ARCHIVED");
    }
    if (!quest.isActive) {
      throw conflict("Inactive quests cannot be completed", "QUEST_INACTIVE");
    }

    const [profile, character] = await Promise.all([
      tx.profile.findUnique({ where: { userId }, select: { timezone: true, dailyStreakTarget: true } }),
      tx.character.findUnique({ where: { userId }, select: { id: true } }),
    ]);
    if (!profile) {
      throw new Error("Account is missing its profile row");
    }
    if (!character) {
      throw new AppError(404, "CHARACTER_NOT_FOUND", "Character not found");
    }
    const timeZone = profile.timezone;

    const { periodKey, localDateStr, localDate } = resolveQuestPeriod(
      quest.questType,
      quest.schedule,
      timeZone,
      now,
    );

    let completion;
    try {
      completion = await tx.questCompletion.create({
        data: {
          userId,
          questId: quest.id,
          periodKey,
          localDate,
          completedAt: now,
          xpAwarded: quest.xpReward,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw conflict("Quest has already been completed for this period.", "QUEST_ALREADY_COMPLETED");
      }
      throw e;
    }

    const xp = await awardXpTx(tx, {
      userId,
      characterId: character.id,
      sourceType: "QUEST_COMPLETION",
      sourceId: completion.id,
      amount: quest.xpReward,
      description: `Completed quest: ${quest.title}`,
      createdAt: now,
    });

    const streak =
      quest.questType === "DAILY"
        ? await recordDailyQuestCompletionTx(tx, {
            userId,
            localDate,
            localDateStr,
            dailyStreakTarget: profile.dailyStreakTarget,
          })
        : undefined;

    const streakDays = streak ? Math.max(streak.bestStreak, streak.currentStreak) : undefined;
    const unlockedAchievements = await evaluateAchievementsTx(tx, {
      userId,
      level: xp.level,
      streakDays,
      now,
    });
    const unlockedCosmetics = await unlockCosmeticsForLevelTx(tx, {
      userId,
      level: xp.level,
      createNotifications: true,
      now,
    });

    const questDto = toQuestDto({
      ...quest,
      _count: { completions: quest._count.completions + 1 },
    });

    return {
      quest: questDto,
      completion: {
        id: completion.id,
        questId: completion.questId,
        periodKey: completion.periodKey,
        localDate: localDateStr,
        completedAt: completion.completedAt.toISOString(),
        xpAwarded: completion.xpAwarded,
      },
      xp,
      ...(streak ? { streak } : {}),
      unlockedAchievements,
      unlockedCosmetics,
    };
  });
}
