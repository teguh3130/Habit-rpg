import { Router, type Response } from "express";
import { loginSchema, refreshBodySchema, registerSchema, type LoginInput, type RefreshBody, type RegisterInput } from "@habit-rpg/shared";
import { env } from "../../config/env.js";
import { handler, ok } from "../../lib/http.js";
import { unauthorized } from "../../lib/errors.js";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { clientTransport } from "../../middleware/clientTransport.js";
import { validateBody } from "../../middleware/validate.js";
import type { createRateLimiters } from "../../middleware/rateLimit.js";
import * as service from "./auth.service.js";

export const REFRESH_COOKIE = "hr_refresh";
const COOKIE_PATH = "/api/v1/auth";

const cookieOptions = () => ({
  httpOnly: true,
  secure: env.cookieSecure,
  sameSite: "strict" as const,
  path: COOKIE_PATH,
});
const setRefreshCookie = (res: Response, token: string) =>
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions(), maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000 });
const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, cookieOptions());

export function createAuthRouter(limits: ReturnType<typeof createRateLimiters>) {
  const r = Router();

  r.post("/register", limits.register, validateBody(registerSchema), handler(async (req, res) => {
    const user = await service.registerUser(req.body as RegisterInput);
    return ok(res, { user }, 201); // no session: the client signs in next
  }));

  r.post("/login", limits.login, clientTransport, validateBody(loginSchema), handler(async (req, res) => {
    const { email, password } = req.body as LoginInput;
    const mobile = req.platform === "mobile";
    const { session, refreshToken } = await service.login(email, password, mobile);
    if (!mobile) setRefreshCookie(res, refreshToken);
    return ok(res, session);
  }));

  r.post("/refresh", limits.refresh, clientTransport, validateBody(refreshBodySchema), handler(async (req, res) => {
    const mobile = req.platform === "mobile";
    const token = mobile ? (req.body as RefreshBody).refreshToken : (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    if (!token) throw unauthorized("Refresh token missing", "INVALID_REFRESH_TOKEN");
    try {
      const { session, refreshToken } = await service.refresh(token, mobile);
      if (!mobile) setRefreshCookie(res, refreshToken);
      return ok(res, session);
    } catch (e) {
      if (!mobile) clearRefreshCookie(res);
      throw e;
    }
  }));

  r.post("/logout", clientTransport, validateBody(refreshBodySchema), handler(async (req, res) => {
    const mobile = req.platform === "mobile";
    const token = mobile ? (req.body as RefreshBody).refreshToken : (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    await service.logout(token);
    if (!mobile) clearRefreshCookie(res);
    return ok(res, { loggedOut: true });
  }));

  r.post("/logout-all", requireAuth, clientTransport, handler(async (req, res) => {
    const revoked = await service.logoutAll(authUserId(req));
    if (req.platform !== "mobile") clearRefreshCookie(res);
    return ok(res, { revokedSessions: revoked });
  }));

  return r;
}
