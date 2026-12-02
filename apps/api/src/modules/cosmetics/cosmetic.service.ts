import type { CosmeticType, Prisma } from "@prisma/client";
import {
  levelFromTotalXp,
  type CosmeticInventoryDto,
  type CosmeticItemDto,
  type CosmeticSlot,
  type EquippedCosmeticsDto,
  type ListCosmeticsQuery,
  type UnlockedCosmeticDto,
} from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { badRequest, forbidden } from "../../lib/errors.js";

const SLOT_CONFIG: Record<
  CosmeticSlot,
  { field: keyof EquippedCosmeticsDto; itemType: CosmeticType }
> = {
  avatar: { field: "avatarId", itemType: "AVATAR" },
  frame: { field: "frameId", itemType: "PROFILE_FRAME" },
  title: { field: "titleId", itemType: "TITLE" },
  badge: { field: "badgeId", itemType: "BADGE" },
  decoration: { field: "decorationId", itemType: "DECORATION" },
};

export interface UnlockCosmeticsInput {
  userId: string;
  level: number;
  createNotifications?: boolean;
  now?: Date;
}

/**
 * Unlocks all active `CosmeticItem`s with `requiredLevel <= level` that `userId` does not yet own.
 * Idempotent and race-safe via `createManyAndReturn({ skipDuplicates: true })` on `(userId, cosmeticItemId)`.
 */
export async function unlockCosmeticsForLevelTx(
  tx: Prisma.TransactionClient,
  input: UnlockCosmeticsInput,
): Promise<UnlockedCosmeticDto[]> {
  const now = input.now ?? new Date();
  const createNotifications = input.createNotifications ?? true;

  const candidates = await tx.cosmeticItem.findMany({
    where: {
      isActive: true,
      requiredLevel: { lte: input.level },
      unlocks: { none: { userId: input.userId } },
    },
    orderBy: [{ requiredLevel: "asc" }, { code: "asc" }],
  });
  if (candidates.length === 0) return [];

  const inserted = await tx.cosmeticUnlock.createManyAndReturn({
    data: candidates.map((c) => ({
      userId: input.userId,
      cosmeticItemId: c.id,
      unlockedAt: now,
    })),
    skipDuplicates: true,
  });
  if (inserted.length === 0) return [];

  const byId = new Map(candidates.map((c) => [c.id, c]));
  const newlyUnlocked = inserted
    .map((row) => {
      const item = byId.get(row.cosmeticItemId);
      if (!item) return null;
      return {
        id: item.id,
        code: item.code,
        name: item.name,
        description: item.description,
        itemType: item.itemType,
        assetPath: item.assetPath,
        requiredLevel: item.requiredLevel,
        unlockedAt: row.unlockedAt.toISOString(),
      } satisfies UnlockedCosmeticDto;
    })
    .filter((v): v is UnlockedCosmeticDto => v !== null);

  if (createNotifications && newlyUnlocked.length > 0) {
    await tx.notification.createMany({
      data: newlyUnlocked.map((c) => ({
        userId: input.userId,
        type: "COSMETIC_UNLOCKED",
        title: `Cosmetic Unlocked: ${c.name}`,
        message: c.description,
        createdAt: now,
      })),
    });
  }

  return newlyUnlocked;
}

function isEquipped(
  code: string,
  itemType: CosmeticType,
  equipped: EquippedCosmeticsDto,
): boolean {
  switch (itemType) {
    case "AVATAR":
      return equipped.avatarId === code;
    case "PROFILE_FRAME":
      return equipped.frameId === code;
    case "TITLE":
      return equipped.titleId === code;
    case "BADGE":
      return equipped.badgeId === code;
    case "DECORATION":
      return equipped.decorationId === code;
  }
}

function toEquippedDto(c: {
  avatarId: string | null;
  frameId: string | null;
  titleId: string | null;
  badgeId: string | null;
  decorationId: string | null;
}): EquippedCosmeticsDto {
  return {
    avatarId: c.avatarId,
    frameId: c.frameId,
    titleId: c.titleId,
    badgeId: c.badgeId,
    decorationId: c.decorationId,
  };
}

export async function listCosmetics(
  userId: string,
  query: ListCosmeticsQuery,
): Promise<CosmeticItemDto[]> {
  const [items, unlocks, character] = await Promise.all([
    prisma.cosmeticItem.findMany({
      where: { isActive: true, ...(query.itemType ? { itemType: query.itemType } : {}) },
      orderBy: [{ requiredLevel: "asc" }, { code: "asc" }],
    }),
    prisma.cosmeticUnlock.findMany({ where: { userId } }),
    prisma.character.findUnique({
      where: { userId },
      select: { avatarId: true, frameId: true, titleId: true, badgeId: true, decorationId: true },
    }),
  ]);

  const unlockMap = new Map(unlocks.map((u) => [u.cosmeticItemId, u]));
  const equipped = toEquippedDto(
    character ?? { avatarId: null, frameId: null, titleId: null, badgeId: null, decorationId: null },
  );

  return items.map((item) => {
    const unlock = unlockMap.get(item.id);
    return {
      id: item.id,
      code: item.code,
      name: item.name,
      description: item.description,
      itemType: item.itemType,
      assetPath: item.assetPath,
      requiredLevel: item.requiredLevel,
      unlocked: Boolean(unlock),
      unlockedAt: unlock ? unlock.unlockedAt.toISOString() : null,
      equipped: isEquipped(item.code, item.itemType, equipped),
    };
  });
}

export async function getMyCosmeticInventory(userId: string): Promise<CosmeticInventoryDto> {
  const [unlocks, character] = await Promise.all([
    prisma.cosmeticUnlock.findMany({
      where: { userId, cosmeticItem: { isActive: true } },
      include: { cosmeticItem: true },
      orderBy: { cosmeticItem: { requiredLevel: "asc" } },
    }),
    prisma.character.findUnique({
      where: { userId },
      select: { avatarId: true, frameId: true, titleId: true, badgeId: true, decorationId: true },
    }),
  ]);

  const equipped = toEquippedDto(
    character ?? { avatarId: null, frameId: null, titleId: null, badgeId: null, decorationId: null },
  );

  const items: CosmeticItemDto[] = unlocks.map((u) => ({
    id: u.cosmeticItem.id,
    code: u.cosmeticItem.code,
    name: u.cosmeticItem.name,
    description: u.cosmeticItem.description,
    itemType: u.cosmeticItem.itemType,
    assetPath: u.cosmeticItem.assetPath,
    requiredLevel: u.cosmeticItem.requiredLevel,
    unlocked: true,
    unlockedAt: u.unlockedAt.toISOString(),
    equipped: isEquipped(u.cosmeticItem.code, u.cosmeticItem.itemType, equipped),
  }));

  return { equipped, items };
}

export async function equipCosmetic(
  userId: string,
  slot: CosmeticSlot,
  code: string | null,
): Promise<EquippedCosmeticsDto> {
  const cfg = SLOT_CONFIG[slot];

  if (code !== null) {
    const item = await prisma.cosmeticItem.findFirst({ where: { code, isActive: true } });
    if (!item) {
      throw badRequest("Unknown cosmetic item", [{ field: "code", message: "Not an available cosmetic" }]);
    }
    if (item.itemType !== cfg.itemType) {
      throw badRequest("Cosmetic does not match slot", [
        { field: "slot", message: `Slot '${slot}' requires ${cfg.itemType}` },
      ]);
    }

    const [character, unlock] = await Promise.all([
      prisma.character.findUnique({ where: { userId }, select: { totalXp: true } }),
      prisma.cosmeticUnlock.findUnique({
        where: { userId_cosmeticItemId: { userId, cosmeticItemId: item.id } },
      }),
    ]);

    const level = levelFromTotalXp(character?.totalXp ?? 0).level;
    if (item.requiredLevel > level) {
      throw forbidden(`This cosmetic unlocks at level ${item.requiredLevel}`, "COSMETIC_LOCKED");
    }
    if (!unlock) {
      throw forbidden("You have not unlocked this cosmetic", "COSMETIC_LOCKED");
    }
  }

  const updated = await prisma.character.update({
    where: { userId },
    data: { [cfg.field]: code },
    select: { avatarId: true, frameId: true, titleId: true, badgeId: true, decorationId: true },
  });

  return toEquippedDto(updated);
}
