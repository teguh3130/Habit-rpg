import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { CLIENT_PLATFORM_HEADER, type ApiResponse, type Health } from "@habit-rpg/shared";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createRateLimiters, defaultRateLimits, type RateLimitConfig } from "./middleware/rateLimit.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { charactersRouter } from "./modules/characters/characters.routes.js";
import { questTemplatesRouter } from "./modules/quest-templates/quest-templates.routes.js";
import { questsRouter } from "./modules/quests/quests.routes.js";
import { streaksRouter } from "./modules/streaks/streaks.routes.js";
import { achievementsRouter } from "./modules/achievements/achievements.routes.js";
import { cosmeticsRouter } from "./modules/cosmetics/cosmetics.routes.js";
import { statisticsRouter } from "./modules/statistics/statistics.routes.js";

export interface AppOptions { rateLimits?: RateLimitConfig }

export function createApp(options: AppOptions = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({
    origin: env.WEB_ORIGIN, // single explicit origin, never "*" (credentials are enabled)
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", CLIENT_PLATFORM_HEADER],
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  const api = express.Router();
  api.get("/health", (_req, res) => {
    const body: ApiResponse<Health> = { success: true, data: { status: "ok", service: "habit-rpg-api", time: new Date().toISOString() } };
    res.json(body);
  });
  api.use("/auth", createAuthRouter(createRateLimiters(options.rateLimits ?? defaultRateLimits)));
  api.use("/users", usersRouter);
  api.use("/characters", charactersRouter);
  api.use("/quest-templates", questTemplatesRouter);
  api.use("/quests", questsRouter);
  api.use("/streaks", streaksRouter);
  api.use("/achievements", achievementsRouter);
  api.use("/cosmetics", cosmeticsRouter);
  api.use("/statistics", statisticsRouter);
  app.use("/api/v1", api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
