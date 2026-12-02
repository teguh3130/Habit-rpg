-- DropIndex
DROP INDEX "quests_user_id_template_id_key";

-- CreateIndex
CREATE INDEX "quests_user_id_template_id_idx" ON "quests"("user_id", "template_id");

-- Not expressible in schema.prisma: a user may hold at most one ACTIVE quest per built-in template.
-- Archiving frees the template again; custom quests (template_id IS NULL) are unlimited.
CREATE UNIQUE INDEX "quests_user_template_active_key" ON "quests"("user_id", "template_id")
  WHERE "template_id" IS NOT NULL AND "archived_at" IS NULL;
