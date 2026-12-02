-- Data-integrity CHECK constraints that Prisma's schema language cannot express.
-- XP is never negative and rewards/grants are strictly positive (no XP penalties).
ALTER TABLE "profiles"          ADD CONSTRAINT "profiles_daily_streak_target_positive" CHECK ("daily_streak_target" > 0);
ALTER TABLE "characters"        ADD CONSTRAINT "characters_total_xp_non_negative"      CHECK ("total_xp" >= 0);
ALTER TABLE "xp_transactions"   ADD CONSTRAINT "xp_transactions_amount_positive"      CHECK ("amount" > 0);
ALTER TABLE "quest_templates"   ADD CONSTRAINT "quest_templates_default_xp_positive"  CHECK ("default_xp" > 0);
ALTER TABLE "quests"            ADD CONSTRAINT "quests_xp_reward_positive"             CHECK ("xp_reward" > 0);
ALTER TABLE "quest_completions" ADD CONSTRAINT "quest_completions_xp_awarded_non_negative" CHECK ("xp_awarded" >= 0);
ALTER TABLE "user_streaks"      ADD CONSTRAINT "user_streaks_current_non_negative"     CHECK ("current_streak" >= 0);
ALTER TABLE "user_streaks"      ADD CONSTRAINT "user_streaks_best_gte_current"         CHECK ("best_streak" >= "current_streak");
ALTER TABLE "streak_days"       ADD CONSTRAINT "streak_days_completed_non_negative"    CHECK ("completed_daily_quests" >= 0);
ALTER TABLE "streak_days"       ADD CONSTRAINT "streak_days_required_positive"         CHECK ("required_daily_quests" > 0);
ALTER TABLE "achievements"      ADD CONSTRAINT "achievements_condition_value_positive" CHECK ("condition_value" > 0);
ALTER TABLE "cosmetic_items"    ADD CONSTRAINT "cosmetic_items_required_level_positive" CHECK ("required_level" >= 1);
