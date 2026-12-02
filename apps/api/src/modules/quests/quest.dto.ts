import type { Prisma } from "@prisma/client";
import type { QuestDto } from "@habit-rpg/shared";

export const questWithCountInclude = {
  _count: { select: { completions: true } },
} satisfies Prisma.QuestInclude;

export type QuestWithCount = Prisma.QuestGetPayload<{ include: typeof questWithCountInclude }>;

export function toQuestDto(q: QuestWithCount): QuestDto {
  return {
    id: q.id,
    templateId: q.templateId,
    isBuiltIn: q.templateId !== null,
    title: q.title,
    description: q.description,
    category: q.category,
    questType: q.questType,
    xpReward: q.xpReward,
    schedule: (q.schedule as Record<string, unknown> | null) ?? null,
    isActive: q.isActive,
    archivedAt: q.archivedAt?.toISOString() ?? null,
    completionCount: q._count.completions,
    createdAt: q.createdAt.toISOString(),
    updatedAt: q.updatedAt.toISOString(),
  };
}
