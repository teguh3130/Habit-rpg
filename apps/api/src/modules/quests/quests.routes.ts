import { Router } from "express";
import { Prisma } from "@prisma/client";
import {
  completeQuestBodySchema,
  createCustomQuestSchema,
  createFromTemplateSchema,
  idParamSchema,
  listQuestsQuerySchema,
  MAX_ACTIVE_QUESTS_PER_USER,
  parseSchedule,
  updateQuestSchema,
  type CreateCustomQuestInput,
  type CreateFromTemplateInput,
  type ListQuestsQuery,
  type Paginated,
  type QuestDto,
  type UpdateQuestInput,
} from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { conflict, notFound } from "../../lib/errors.js";
import { handler, ok } from "../../lib/http.js";
import { assertOwner, authUserId, requireAuth } from "../../middleware/authenticate.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate.js";
import { questWithCountInclude, toQuestDto } from "./quest.dto.js";
import { completeQuest } from "./questCompletion.service.js";

export const questsRouter = Router();
questsRouter.use(requireAuth);

const jsonSchedule = (s: Record<string, unknown> | null) =>
  s === null ? Prisma.DbNull : (s as Prisma.InputJsonValue);

questsRouter.get("/", validateQuery(listQuestsQuerySchema), handler(async (req, res) => {
  const userId = authUserId(req);
  const { status, questType, category, q, page, pageSize } = req.query as unknown as ListQuestsQuery;

  const statusWhere: Prisma.QuestWhereInput =
    status === "active"
      ? { archivedAt: null, isActive: true }
      : status === "inactive"
        ? { archivedAt: null, isActive: false }
        : status === "archived"
          ? { archivedAt: { not: null } }
          : {};

  const where: Prisma.QuestWhereInput = {
    userId,
    ...statusWhere,
    ...(questType ? { questType } : {}),
    ...(category ? { category } : {}),
    ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.quest.count({ where }),
    prisma.quest.findMany({
      where,
      include: questWithCountInclude,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const body: Paginated<QuestDto> = {
    items: rows.map(toQuestDto),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
  return ok(res, body);
}));

questsRouter.post("/", handler(async (req, res, next) => {
  const userId = authUserId(req);
  const body = req.body as Record<string, unknown> | undefined;
  const fromTemplate = Boolean(body && typeof body === "object" && "templateId" in body);

  const activeCount = await prisma.quest.count({ where: { userId, archivedAt: null } });
  if (activeCount >= MAX_ACTIVE_QUESTS_PER_USER) {
    throw conflict(`Maximum of ${MAX_ACTIVE_QUESTS_PER_USER} non-archived quests reached`, "QUEST_LIMIT_REACHED");
  }

  if (fromTemplate) {
    const parsed = createFromTemplateSchema.safeParse(req.body);
    if (!parsed.success) return next(parsed.error);
    const input: CreateFromTemplateInput = parsed.data;

    const template = await prisma.questTemplate.findFirst({ where: { id: input.templateId, isActive: true } });
    if (!template) throw notFound("Quest template not found");

    const schedule = parseSchedule(template.questType, input.schedule);
    try {
      const created = await prisma.quest.create({
        data: {
          userId,
          templateId: template.id,
          title: template.title,
          description: template.description,
          category: template.category,
          xpReward: template.defaultXp,
          questType: template.questType,
          schedule: jsonSchedule(schedule),
        },
        include: questWithCountInclude,
      });
      return ok(res, toQuestDto(created), 201);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw conflict("You already have an active quest from this template", "TEMPLATE_ALREADY_ADOPTED");
      }
      throw e;
    }
  }

  const parsed = createCustomQuestSchema.safeParse(req.body);
  if (!parsed.success) return next(parsed.error);
  const input: CreateCustomQuestInput = parsed.data;
  const schedule = parseSchedule(input.questType, input.schedule);

  const created = await prisma.quest.create({
    data: {
      userId,
      templateId: null,
      title: input.title,
      description: input.description,
      category: input.category,
      xpReward: input.xpReward,
      questType: input.questType,
      schedule: jsonSchedule(schedule),
    },
    include: questWithCountInclude,
  });
  return ok(res, toQuestDto(created), 201);
}));

questsRouter.get("/:id", validateParams(idParamSchema), handler(async (req, res) => {
  const quest = await prisma.quest.findUnique({ where: { id: req.params.id }, include: questWithCountInclude });
  assertOwner(req, quest?.userId);
  return ok(res, toQuestDto(quest!));
}));

questsRouter.patch("/:id", validateParams(idParamSchema), validateBody(updateQuestSchema), handler(async (req, res) => {
  const quest = await prisma.quest.findUnique({ where: { id: req.params.id }, include: questWithCountInclude });
  assertOwner(req, quest?.userId);
  if (quest!.archivedAt) throw conflict("Archived quests cannot be modified", "QUEST_ARCHIVED");

  const input = req.body as UpdateQuestInput;
  const hasHistory = quest!._count.completions > 0;
  if (hasHistory) {
    if ((input.category && input.category !== quest!.category) || (input.questType && input.questType !== quest!.questType)) {
      throw conflict("Category and questType cannot be changed after a quest has completions", "QUEST_HAS_HISTORY");
    }
  }

  const nextType = input.questType ?? quest!.questType;
  let nextSchedule: Prisma.InputJsonValue | typeof Prisma.DbNull | undefined;
  if (input.schedule !== undefined) {
    nextSchedule = jsonSchedule(parseSchedule(nextType, input.schedule));
  } else if (input.questType && input.questType !== quest!.questType && quest!.schedule !== null) {
    // Switching questType without a new schedule: keep existing only if valid for the new type, else clear.
    try {
      nextSchedule = jsonSchedule(parseSchedule(nextType, quest!.schedule));
    } catch {
      nextSchedule = Prisma.DbNull;
    }
  }

  const updated = await prisma.quest.update({
    where: { id: quest!.id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.xpReward !== undefined ? { xpReward: input.xpReward } : {}),
      ...(input.questType !== undefined ? { questType: input.questType } : {}),
      ...(nextSchedule !== undefined ? { schedule: nextSchedule } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: questWithCountInclude,
  });
  return ok(res, toQuestDto(updated));
}));

questsRouter.delete("/:id", validateParams(idParamSchema), handler(async (req, res) => {
  const quest = await prisma.quest.findUnique({ where: { id: req.params.id }, include: questWithCountInclude });
  assertOwner(req, quest?.userId);

  if (quest!.archivedAt) return ok(res, toQuestDto(quest!));

  const archived = await prisma.quest.update({
    where: { id: quest!.id },
    data: { archivedAt: new Date(), isActive: false },
    include: questWithCountInclude,
  });
  return ok(res, toQuestDto(archived));
}));

questsRouter.post(
  "/:id/complete",
  validateParams(idParamSchema),
  validateBody(completeQuestBodySchema),
  handler(async (req, res) => {
    const result = await completeQuest(authUserId(req), req.params.id!);
    return ok(res, result);
  }),
);
