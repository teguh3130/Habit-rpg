import type { Prisma } from "@prisma/client";
import { levelFromTotalXp, type AuthUserDto } from "@habit-rpg/shared";

export const userDtoInclude = { profile: true, character: true } satisfies Prisma.UserInclude;
type UserWithRelations = Prisma.UserGetPayload<{ include: typeof userDtoInclude }>;

/** Explicit allow-list: passwordHash and any internal column can never leak by accident. */
export function toUserDto(u: UserWithRelations): AuthUserDto {
  const lvl = u.character ? levelFromTotalXp(u.character.totalXp) : null;
  return {
    id: u.id,
    email: u.email,
    emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    profile: u.profile && {
      displayName: u.profile.displayName,
      timezone: u.profile.timezone,
      dailyStreakTarget: u.profile.dailyStreakTarget,
      theme: u.profile.theme,
    },
    character: u.character && lvl && {
      characterName: u.character.characterName,
      avatarId: u.character.avatarId,
      totalXp: u.character.totalXp,
      level: lvl.level,
      xpIntoLevel: lvl.xpIntoLevel,
      xpForNextLevel: lvl.xpForNext,
    },
  };
}
