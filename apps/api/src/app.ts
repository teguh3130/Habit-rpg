import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import type { ApiResponse, Health } from "@habit-rpg/shared";
import { env } from "./env.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/v1/health", (_req, res) => {
    const body: ApiResponse<Health> = { success: true, data: { status: "ok", service: "habit-rpg-api", time: new Date().toISOString() } };
    res.json(body);
  });

  app.use((_req, res) => {
    const body: ApiResponse<never> = { success: false, error: { code: "NOT_FOUND", message: "Route not found" } };
    res.status(404).json(body);
  });
  return app;
}
