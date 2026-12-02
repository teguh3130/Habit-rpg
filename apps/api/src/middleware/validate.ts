import type { RequestHandler } from "express";
import type { ZodTypeAny } from "zod";

const make = (part: "body" | "query" | "params") => (schema: ZodTypeAny): RequestHandler => (req, _res, next) => {
  const result = schema.safeParse(req[part]);
  if (!result.success) return next(result.error);
  (req as unknown as Record<string, unknown>)[part] = result.data; // parsed value; unknown keys stripped (or rejected by .strict())
  next();
};

export const validateBody = make("body");
export const validateQuery = make("query");
export const validateParams = make("params");
