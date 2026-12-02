import type { Character } from "@prisma/client";
import { levelFromTotalXp, type CharacterDto } from "@habit-rpg/shared";

/** Level is always derived from totalXp here; it is never stored or accepted from clients. */
export function toCharacterDto(c: Character): CharacterDto {
  const s = levelFromTotalXp(c.totalXp);
  return {
    id: c.id,
    characterName: c.characterName,
    avatarId: c.avatarId,
    frameId: c.frameId,
    titleId: c.titleId,
    badgeId: c.badgeId,
    decorationId: c.decorationId,
    totalXp: c.totalXp,
    level: s.level,
    currentLevelXp: s.xpIntoLevel,
    nextLevelXp: s.xpForNext,
    progressToNextLevel: Math.round(s.progress * 10_000) / 10_000,
  };
}
