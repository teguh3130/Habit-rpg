import { z } from "zod";

export const COSMETIC_TYPES = ["AVATAR", "PROFILE_FRAME", "TITLE", "BADGE", "DECORATION"] as const;
export type CosmeticType = (typeof COSMETIC_TYPES)[number];

export const COSMETIC_SLOTS = ["avatar", "frame", "title", "badge", "decoration"] as const;
export type CosmeticSlot = (typeof COSMETIC_SLOTS)[number];

export const cosmeticTypeSchema = z.enum(COSMETIC_TYPES);
export const cosmeticSlotSchema = z.enum(COSMETIC_SLOTS);

export const listCosmeticsQuerySchema = z.object({
  itemType: cosmeticTypeSchema.optional(),
}).strict();
export type ListCosmeticsQuery = z.infer<typeof listCosmeticsQuerySchema>;

export const equipCosmeticSchema = z.object({
  slot: cosmeticSlotSchema,
  code: z.string().trim().min(1).max(64).nullable(),
}).strict();
export type EquipCosmeticInput = z.infer<typeof equipCosmeticSchema>;

export interface CosmeticItemDto {
  id: string;
  code: string;
  name: string;
  description: string;
  itemType: CosmeticType;
  assetPath: string;
  requiredLevel: number;
  unlocked: boolean;
  unlockedAt: string | null;
  equipped: boolean;
}

export interface UnlockedCosmeticDto {
  id: string;
  code: string;
  name: string;
  description: string;
  itemType: CosmeticType;
  assetPath: string;
  requiredLevel: number;
  unlockedAt: string;
}

export interface EquippedCosmeticsDto {
  avatarId: string | null;
  frameId: string | null;
  titleId: string | null;
  badgeId: string | null;
  decorationId: string | null;
}

export interface CosmeticInventoryDto {
  equipped: EquippedCosmeticsDto;
  items: CosmeticItemDto[];
}
