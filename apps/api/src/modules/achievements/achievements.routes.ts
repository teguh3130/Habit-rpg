import { Router } from "express";
import { handler, ok } from "../../lib/http.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { listAchievements, listMyAchievements } from "./achievement.service.js";

export const achievementsRouter = Router();
achievementsRouter.use(requireAuth);

achievementsRouter.get("/", handler(async (req, res) => {
  const items = await listAchievements(authUserId(req));
  return ok(res, { items });
}));

achievementsRouter.get("/me", handler(async (req, res) => {
  const items = await listMyAchievements(authUserId(req));
  return ok(res, { items });
}));
