import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ApiResponse } from "@habit-rpg/shared";

export const ok = <T>(res: Response, data: T, status = 200) => {
  const body: ApiResponse<T> = { success: true, data };
  return res.status(status).json(body);
};

/** Forwards rejected promises to the central error handler (Express 4 does not). */
export const handler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req, res, next).catch(next); };
