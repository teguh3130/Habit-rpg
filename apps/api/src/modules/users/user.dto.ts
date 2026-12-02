import type { Prisma, ThemePreference } from "@prisma/client";
import type { Theme, UserDto } from "@habit-rpg/shared";
import { toCharacterDto } from "../characters/character.dto.js";

export const userDtoInclude = { profile: true, character: true } satisfies Prisma.UserInclude;
type UserWithRelations = Prisma.UserGetPayload<{ include: typeof userDtoInclude }>;

/** DB enum DARK_FANTASY <-> API value dark-fantasy. */
export const themeToApi = (t: ThemePreference): Theme => t.toLowerCase().replace("_", "-") as Theme;
export const themeToDb = (t: Theme): ThemePreference => t.toUpperCase().replace("-", "_") as ThemePreference;

/** Explicit allow-list: passwordHash and any internal column can never leak by accident. */
export function toUserDto(u: UserWithRelations): UserDto {
  if (!u.profile) throw new Error("Account is missing its profile row");
  return {
    id: u.id,
    email: u.email,
    emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
    displayName: u.profile.displayName,
    timezone: u.profile.timezone,
    dailyStreakTarget: u.profile.dailyStreakTarget,
    theme: themeToApi(u.profile.theme),
    character: u.character && toCharacterDto(u.character),
    createdAt: u.createdAt.toISOString(),
  };
}
