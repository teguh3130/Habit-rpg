import type { CosmeticSlot, CosmeticType } from "@habit-rpg/shared";

export const COSMETIC_TYPE_TO_SLOT: Record<CosmeticType, CosmeticSlot> = {
  AVATAR: "avatar",
  PROFILE_FRAME: "frame",
  TITLE: "title",
  BADGE: "badge",
  DECORATION: "decoration",
};

export const COSMETIC_TYPE_LABELS: Record<CosmeticType, string> = {
  AVATAR: "Avatar",
  PROFILE_FRAME: "Profile Frame",
  TITLE: "Title",
  BADGE: "Badge",
  DECORATION: "Decoration",
};

export const COSMETIC_SLOT_LABELS: Record<CosmeticSlot, string> = {
  avatar: "Avatar Slot",
  frame: "Frame Slot",
  title: "Title Slot",
  badge: "Badge Slot",
  decoration: "Decoration Slot",
};
