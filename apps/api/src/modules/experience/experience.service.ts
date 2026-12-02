import type { Prisma, XpSourceType } from "@prisma/client";
import { levelFromTotalXp, type XpAwardResultDto } from "@habit-rpg/shared";

export interface AwardXpInput {
  userId: string;
  characterId: string;
  sourceType: XpSourceType;
  sourceId: string;
  amount: number;
  description: string;
  createdAt?: Date;
}

/**
 * Atomically records an XP ledger entry and increments `Character.totalXp`
 * inside an existing database transaction. Never call outside `prisma.$transaction`.
 */
export async function awardXpTx(tx: Prisma.TransactionClient, input: AwardXpInput): Promise<XpAwardResultDto> {
  await tx.xpTransaction.create({
    data: {
      userId: input.userId,
      characterId: input.characterId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      amount: input.amount,
      description: input.description,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    },
  });

  const updated = await tx.character.update({
    where: { id: input.characterId },
    data: { totalXp: { increment: input.amount } },
    select: { totalXp: true },
  });

  const previous = levelFromTotalXp(updated.totalXp - input.amount);
  const current = levelFromTotalXp(updated.totalXp);

  return {
    awarded: input.amount,
    totalXp: updated.totalXp,
    level: current.level,
    previousLevel: previous.level,
    leveledUp: current.level > previous.level,
    currentLevelXp: current.xpIntoLevel,
    nextLevelXp: current.xpForNext,
    progressToNextLevel: Math.round(current.progress * 10_000) / 10_000,
  };
}
