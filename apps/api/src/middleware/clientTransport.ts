import type { NextFunction, Request, Response } from "express";
import { CLIENT_PLATFORM_HEADER, type ClientPlatform } from "@habit-rpg/shared";
import { env } from "../config/env.js";
import { forbidden } from "../lib/errors.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { platform?: ClientPlatform }
  }
}

/**
 * Decides how the refresh token travels.
 *  - `X-Client-Platform: mobile` -> request/response body (client keeps it in SecureStore). Cookies are ignored.
 *  - anything else (web)         -> HttpOnly cookie. Because browsers attach cookies automatically, web requests
 *    must pass CSRF defences: the custom header (forces a CORS preflight) and an exact Origin match.
 */
export function clientTransport(req: Request, _res: Response, next: NextFunction) {
  const header = String(req.headers[CLIENT_PLATFORM_HEADER] ?? "").toLowerCase();
  if (header === "mobile") {
    req.platform = "mobile";
    return next();
  }
  req.platform = "web";
  if (header !== "web") return next(forbidden("Missing X-Client-Platform header", "CSRF_REJECTED"));
  if (req.headers.origin !== env.WEB_ORIGIN) return next(forbidden("Origin not allowed", "CSRF_REJECTED"));
  next();
}
