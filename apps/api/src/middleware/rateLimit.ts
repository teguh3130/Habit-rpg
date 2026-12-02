import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";

export interface LimitRule { windowMs: number; limit: number }
export interface RateLimitConfig { register: LimitRule; login: LimitRule; refresh: LimitRule }

export const defaultRateLimits: RateLimitConfig = {
  register: { windowMs: 60 * 60_000, limit: 10 },
  login: { windowMs: 15 * 60_000, limit: 10 },
  refresh: { windowMs: 15 * 60_000, limit: 60 },
};

const make = (rule: LimitRule): RequestHandler =>
  rateLimit({
    windowMs: rule.windowMs,
    limit: rule.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ success: false, error: { code: "RATE_LIMITED", message: "Too many requests, please try again later" } });
    },
  });

export const createRateLimiters = (cfg: RateLimitConfig) => ({
  register: make(cfg.register),
  login: make(cfg.login),
  refresh: make(cfg.refresh),
});
