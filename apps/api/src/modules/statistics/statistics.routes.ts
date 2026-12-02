import { Router } from "express";
import {
  statisticsExperienceQuerySchema,
  statisticsRangeQuerySchema,
  type StatisticsExperienceQuery,
  type StatisticsRangeQuery,
} from "@habit-rpg/shared";
import { handler, ok } from "../../lib/http.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateQuery } from "../../middleware/validate.js";
import {
  getActivityStatistics,
  getExperienceStatistics,
  getOverviewStatistics,
  getQuestStatistics,
} from "./statistics.service.js";

export const statisticsRouter = Router();
statisticsRouter.use(requireAuth);

statisticsRouter.get("/overview", handler(async (req, res) => {
  const data = await getOverviewStatistics(authUserId(req));
  return ok(res, data);
}));

statisticsRouter.get("/quests", validateQuery(statisticsRangeQuerySchema), handler(async (req, res) => {
  const data = await getQuestStatistics(authUserId(req), req.query as unknown as StatisticsRangeQuery);
  return ok(res, data);
}));

statisticsRouter.get("/experience", validateQuery(statisticsExperienceQuerySchema), handler(async (req, res) => {
  const data = await getExperienceStatistics(authUserId(req), req.query as unknown as StatisticsExperienceQuery);
  return ok(res, data);
}));

statisticsRouter.get("/activity", validateQuery(statisticsRangeQuerySchema), handler(async (req, res) => {
  const data = await getActivityStatistics(authUserId(req), req.query as unknown as StatisticsRangeQuery);
  return ok(res, data);
}));
