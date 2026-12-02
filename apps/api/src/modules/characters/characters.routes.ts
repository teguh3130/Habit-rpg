import { Router } from "express";
import { updateCharacterSchema, type UpdateCharacterInput } from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { AppError, forbidden, unauthorized } from "../../lib/errors.js";
import { handler, ok } from "../../lib/http.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { equipCosmetic } from "../cosmetics/cosmetic.service.js";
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
  await loadCharacter(userId);

  if (input.avatarId !== undefined) {
    // Validates active status, AVATAR type, requiredLevel, and CosmeticUnlock ownership.
    try {
      await equipCosmetic(userId, "avatar", input.avatarId);
    } catch (e) {
      if (e instanceof AppError && e.code === "COSMETIC_LOCKED") {
        throw forbidden(e.message, "AVATAR_LOCKED");
      }
      throw e;
    }
  }

  // Only whitelisted fields can reach the database; totalXp/level are not part of the schema.
  const updated =
    input.characterName !== undefined
      ? await prisma.character.update({ where: { userId }, data: { characterName: input.characterName } })
      : await loadCharacter(userId);
  return ok(res, toCharacterDto(updated));
}));
