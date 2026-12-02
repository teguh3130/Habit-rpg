import { Router } from "express";
import { streakHistoryQuerySchema, type StreakHistoryQuery } from "@habit-rpg/shared";
import { handler, ok } from "../../lib/http.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateQuery } from "../../middleware/validate.js";
import { getMyStreak, getStreakHistory } from "./streak.service.js";

export const streaksRouter = Router();
streaksRouter.use(requireAuth);

streaksRouter.get("/me", handler(async (req, res) => {
  const summary = await getMyStreak(authUserId(req));
  return ok(res, summary);
}));

streaksRouter.get("/history", validateQuery(streakHistoryQuerySchema), handler(async (req, res) => {
  const history = await getStreakHistory(authUserId(req), req.query as unknown as StreakHistoryQuery);
  return ok(res, history);
}));
