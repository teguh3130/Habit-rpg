import { Router } from "express";
import type { Prisma, QuestTemplate } from "@prisma/client";
import { listTemplatesQuerySchema, type ListTemplatesQuery, type Paginated, type QuestTemplateDto } from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { handler, ok } from "../../lib/http.js";
import { requireAuth } from "../../middleware/authenticate.js";
import { validateQuery } from "../../middleware/validate.js";

export const questTemplatesRouter = Router();
questTemplatesRouter.use(requireAuth); // global catalog, but the app is sign-in only

const toDto = (t: QuestTemplate): QuestTemplateDto => ({
  id: t.id, slug: t.slug, title: t.title, description: t.description,
  category: t.category, questType: t.questType, defaultXp: t.defaultXp,
});

questTemplatesRouter.get("/", validateQuery(listTemplatesQuerySchema), handler(async (req, res) => {
  const { page, pageSize, category, questType, q } = req.query as unknown as ListTemplatesQuery;
  const where: Prisma.QuestTemplateWhereInput = {
    isActive: true, // inactive templates are never listed
    ...(category ? { category } : {}),
    ...(questType ? { questType } : {}),
    ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
  };
  const [total, rows] = await prisma.$transaction([
    prisma.questTemplate.count({ where }),
    prisma.questTemplate.findMany({ where, orderBy: [{ questType: "asc" }, { title: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  const body: Paginated<QuestTemplateDto> = { items: rows.map(toDto), page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  return ok(res, body);
}));
