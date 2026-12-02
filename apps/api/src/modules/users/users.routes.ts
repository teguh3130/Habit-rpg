import { Router } from "express";
import { updateProfileSchema, type UpdateProfileInput } from "@habit-rpg/shared";
import { authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateBody } from "../../middleware/validate.js";
import { handler, ok } from "../../lib/http.js";
import { prisma } from "../../lib/db.js";
import { unauthorized } from "../../lib/errors.js";
import { themeToDb, toUserDto, userDtoInclude } from "./user.dto.js";

export const usersRouter = Router();
usersRouter.use(requireAuth);

const loadUser = async (userId: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: userDtoInclude });
  if (!user) throw unauthorized("Account no longer exists", "INVALID_ACCESS_TOKEN");
  return user;
};

usersRouter.get("/me", handler(async (req, res) => ok(res, toUserDto(await loadUser(authUserId(req))))));

/**
 * Partial update of the caller's own profile. Email, XP and streak history are not reachable from here:
 * the schema is strict, so unknown keys (email, userId, totalXp ...) are rejected with 400.
 * Changing dailyStreakTarget only affects future days; existing streak_days rows are never touched.
 */
usersRouter.patch("/me", validateBody(updateProfileSchema), handler(async (req, res) => {
  const userId = authUserId(req);
  const input = req.body as UpdateProfileInput;
  await loadUser(userId);
  await prisma.profile.update({
    where: { userId },
    data: {
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.dailyStreakTarget !== undefined ? { dailyStreakTarget: input.dailyStreakTarget } : {}),
      ...(input.theme !== undefined ? { theme: themeToDb(input.theme) } : {}),
    },
  });
  return ok(res, toUserDto(await loadUser(userId)));
}));
