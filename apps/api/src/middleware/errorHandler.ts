import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import type { ApiFailure } from "@habit-rpg/shared";
import { AppError } from "../lib/errors.js";

const fail = (code: string, message: string, details?: unknown): ApiFailure =>
  ({ success: false, error: { code, message, ...(details === undefined ? {} : { details }) } });

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(fail("NOT_FOUND", "Route not found"));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return res.status(400).json(fail("VALIDATION_ERROR", "Invalid request", details));
  }
  if (err instanceof AppError) {
    return res.status(err.status).json(fail(err.code, err.message, err.details));
  }
  const type = (err as { type?: string })?.type;
  if (type === "entity.parse.failed") return res.status(400).json(fail("INVALID_JSON", "Request body is not valid JSON"));
  if (type === "entity.too.large") return res.status(413).json(fail("PAYLOAD_TOO_LARGE", "Request body too large"));

  // Unknown: log the error name and message only (never the request, headers, or tokens).
  console.error(`[error] ${req.method} ${req.path}:`, err instanceof Error ? `${err.name}: ${err.message}` : "unknown error");
  return res.status(500).json(fail("INTERNAL_ERROR", "Something went wrong"));
};
