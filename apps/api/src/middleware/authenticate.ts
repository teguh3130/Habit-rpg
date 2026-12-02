import type { NextFunction, Request, Response } from "express";
import { unauthorized, notFound } from "../lib/errors.js";
import { verifyAccessToken } from "../lib/tokens.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set only by `requireAuth`, from a verified access token. Never from the request body. */
      auth?: { userId: string };
    }
  }
}

/** Protects a route. Identity comes exclusively from the verified `Authorization: Bearer` JWT. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    const match = header && /^Bearer ([A-Za-z0-9\-_.]+)$/.exec(header);
    if (!match?.[1]) throw unauthorized();
    try {
      req.auth = await verifyAccessToken(match[1]);
    } catch {
      throw unauthorized("Invalid or expired access token", "INVALID_ACCESS_TOKEN");
    }
    next();
  } catch (e) {
    next(e);
  }
}

/** The only sanctioned way for handlers to learn who is calling. */
export function authUserId(req: Request): string {
  if (!req.auth) throw unauthorized();
  return req.auth.userId;
}

/**
 * Ownership guard for later modules: call with the `userId` of a loaded record.
 * Responds 404 (not 403) so the existence of other users' records is not revealed.
 */
export function assertOwner(req: Request, ownerUserId: string | null | undefined): void {
  if (!ownerUserId || ownerUserId !== authUserId(req)) throw notFound();
}
