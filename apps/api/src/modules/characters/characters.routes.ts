import { Router } from "express";
import { levelFromTotalXp, updateCharacterSchema, type UpdateCharacterInput } from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { forbidden, badRequest, unauthorized } from "../../lib/errors.js";
import { handler, ok } from "../../lib/http.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { toCharacterDto } from "./character.dto.js";

export const charactersRouter = Router();
charactersRouter.use(requireAuth);

const loadCharacter = async (userId: string) => {
  const c = await prisma.character.findUnique({ where: { userId } });
  if (!c) throw unauthorized("Account no longer exists", "INVALID_ACCESS_TOKEN");
  return c;
};

charactersRouter.get("/me", handler(async (req, res) => ok(res, toCharacterDto(await loadCharacter(authUserId(req))))));

charactersRouter.patch("/me", validateBody(updateCharacterSchema), handler(async (req, res) => {
  const userId = authUserId(req);
  const input = req.body as UpdateCharacterInput;
  const current = await loadCharacter(userId);

  if (input.avatarId) {
    // Avatars come from the cosmetic catalog; equipping respects the item's level requirement.
    const item = await prisma.cosmeticItem.findFirst({ where: { code: input.avatarId, itemType: "AVATAR", isActive: true } });
    if (!item) throw badRequest("Unknown avatar", [{ field: "avatarId", message: "Not an available avatar" }]);
    if (item.requiredLevel > levelFromTotalXp(current.totalXp).level) {
      throw forbidden(`This avatar unlocks at level ${item.requiredLevel}`, "AVATAR_LOCKED");
    }
  }

  // Only the two whitelisted fields can reach the database; totalXp/level are not part of the schema.
  const updated = await prisma.character.update({
    where: { userId },
    data: {
      ...(input.characterName !== undefined ? { characterName: input.characterName } : {}),
      ...(input.avatarId !== undefined ? { avatarId: input.avatarId } : {}),
    },
  });
  return ok(res, toCharacterDto(updated));
}));
