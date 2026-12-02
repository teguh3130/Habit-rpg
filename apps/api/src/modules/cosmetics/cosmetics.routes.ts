import { Router } from "express";
import {
  equipCosmeticSchema,
  listCosmeticsQuerySchema,
  type EquipCosmeticInput,
  type ListCosmeticsQuery,
} from "@habit-rpg/shared";
import { handler, ok } from "../../lib/http.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateBody, validateQuery } from "../../middleware/validate.js";
import { equipCosmetic, getMyCosmeticInventory, listCosmetics } from "./cosmetic.service.js";

export const cosmeticsRouter = Router();
cosmeticsRouter.use(requireAuth);

cosmeticsRouter.get("/", validateQuery(listCosmeticsQuerySchema), handler(async (req, res) => {
  const items = await listCosmetics(authUserId(req), req.query as unknown as ListCosmeticsQuery);
  return ok(res, { items });
}));

cosmeticsRouter.get("/me", handler(async (req, res) => {
  const inventory = await getMyCosmeticInventory(authUserId(req));
  return ok(res, inventory);
}));

cosmeticsRouter.patch("/equip", validateBody(equipCosmeticSchema), handler(async (req, res) => {
  const { slot, code } = req.body as EquipCosmeticInput;
  const equipped = await equipCosmetic(authUserId(req), slot, code);
  return ok(res, { equipped });
}));
