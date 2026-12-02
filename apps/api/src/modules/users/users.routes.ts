import { Router } from "express";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { handler, ok } from "../../lib/http.js";
import { prisma } from "../../lib/db.js";
import { unauthorized } from "../../lib/errors.js";
import { toUserDto, userDtoInclude } from "./user.dto.js";

export const usersRouter = Router();

usersRouter.get("/me", requireAuth, handler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: authUserId(req) }, include: userDtoInclude });
  if (!user) throw unauthorized("Account no longer exists", "INVALID_ACCESS_TOKEN");
  return ok(res, toUserDto(user));
}));
