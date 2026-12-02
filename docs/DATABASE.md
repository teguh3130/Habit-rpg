# Database

PostgreSQL 15+ (developed on 19) with Prisma 6.19 (ORM + Migrate). UUID primary keys (`gen_random_uuid()`), `timestamptz` timestamps, `DATE` for user-local calendar dates, JSONB only for `quests.schedule`.

## Setup
1. Install PostgreSQL (https://www.postgresql.org/download/windows/ or `winget install PostgreSQL.PostgreSQL.17`).
2. Create role and database (`psql -U postgres`):
   ```sql
   CREATE USER habit WITH PASSWORD 'CHANGE_ME' CREATEDB;  -- CREATEDB lets Prisma Migrate use a shadow database
   CREATE DATABASE habit_rpg OWNER habit;
   ```
3. Copy `.env.example` to `.env` and set `DATABASE_URL="postgresql://habit:CHANGE_ME@localhost:5432/habit_rpg"` (URL-encode special characters). `.env` is git-ignored; never commit it.
4. `pnpm install`, then:

| Task | Command |
|---|---|
| Apply migrations (dev, creates new ones from schema changes) | `pnpm db:migrate` |
| Apply existing migrations only (CI/prod) | `pnpm db:deploy` |
| Migration status | `pnpm db:status` |
| Generate client | `pnpm db:generate` |
| Seed (idempotent) | `pnpm db:seed` |
| Inspect data | `pnpm db:studio` or `psql -U habit -d habit_rpg -c "\dt"` |

Configuration lives in `prisma.config.ts` (loads root `.env`). Never run `prisma migrate reset` against data you want to keep.

## Design rules
- **Level is derived** from `characters.total_xp` (XP from level L to L+1 = 100 x L); it is not stored.
- **XP ledger**: every grant is a row in `xp_transactions`, unique on `(source_type, source_id)` for idempotency. `characters.total_xp` must equal the ledger sum (maintained by the backend inside one DB transaction).
- **No XP penalties**: `xp_transactions.amount > 0`, `total_xp >= 0`.
- **Period keys** (`quest_completions.period_key`): daily `YYYY-MM-DD` (user local date), weekly `YYYY-Www` (ISO week), main `ONCE`. Unique `(quest_id, period_key)` blocks double rewards, including concurrent requests.
- **Quests are archived, not deleted** (`archived_at`); completions reference quests with `ON DELETE NO ACTION`.
- Deleting a user cascades to all of that user's data.
- CHECK constraints (positive XP/targets, non-negative counters) are in migration `add_check_constraints`.

## Tables
| Table | Purpose / key constraints |
|---|---|
| `users` | email unique, password hash, `email_verified_at` |
| `profiles` | 1:1 user; display name, IANA `timezone`, `daily_streak_target` (>0, default 3), `theme` (DARK_FANTASY, LIGHT_FANTASY, SYSTEM) |
| `characters` | 1:1 user; `character_name`, `avatar_id`, `total_xp` |
| `xp_transactions` | XP ledger; unique `(source_type, source_id)`; index `(user_id, created_at)` |
| `quest_templates` | built-in catalog; unique `slug` (seed key) |
| `quests` | user quests (from template or custom); unique `(user_id, template_id)`; `schedule` JSONB; `archived_at` |
| `quest_completions` | unique `(quest_id, period_key)`; indexes on `(user_id, completed_at)`, `(user_id, local_date)` |
| `user_streaks` | 1:1 user; current/best streak, `last_qualified_date` |
| `streak_days` | unique `(user_id, local_date)`; completed vs required snapshot, `is_qualified` |
| `achievements` | unique `code`; condition type/value (+ optional category) |
| `user_achievements` | unique `(user_id, achievement_id)` |
| `cosmetic_items` | unique `code`; visual only; `required_level` |
| `cosmetic_unlocks` | unique `(user_id, cosmetic_item_id)` |
| `refresh_tokens` | unique `token_hash` (hash only), `expires_at`, `revoked_at` |
| `notifications` | per-user, index `(user_id, is_read, created_at)` |

## Relations
`User` 1-1 `Profile`, `Character`, `UserStreak`; `User` 1-N `Quest`, `QuestCompletion`, `XpTransaction`, `StreakDay`, `UserAchievement`, `CosmeticUnlock`, `RefreshToken`, `Notification`. `QuestTemplate` 1-N `Quest` (SET NULL). `Quest` 1-N `QuestCompletion`. `Character` 1-N `XpTransaction`. `Achievement` / `CosmeticItem` 1-N their unlock tables.

## Seed data
23 quest templates (11 daily, 6 weekly, 6 main, all six categories), 5 achievements (First Step, Early Adventurer, Consistent Soul, Quest Hunter, Knowledge Seeker), 12 cosmetic items (avatar, profile frame, title, badge, decoration). Upserted by slug/code. No user accounts are seeded.

## Tests
`apps/api/src/db/schema.integration.test.ts` runs against the local database (skipped if `DATABASE_URL` is unset) and cleans up its own users.

## Note on migration history
`..._init_habit_rpg_schema` (real schema) is followed by an accidental empty migration of the same name (a no-op applied by a repeated `migrate dev`); it is harmless and kept so history matches the database.

## Product design notes (for later phases)
Original fantasy-adventurer-journal / guild / quest-board identity; avoid generic SaaS dashboards, heavy gradients, glassmorphism, glow and card overuse; every decoration must serve a purpose. Themes: Dark Fantasy, Light Fantasy, System (stored in `profiles.theme`, shared by web and Android).

## Phase 3 change: refresh token families
Migration `..._refresh_token_family` (additive, no data touched) adds `refresh_tokens.family_id` (uuid, indexed, default `gen_random_uuid()`) and `rotated_at` (timestamptz) to support rotation and reuse detection. Migration history is otherwise unchanged (the empty `..._init_habit_rpg_schema` migration only contains a comment; the CHECK constraints live in `..._add_check_constraints`, and are intentionally not representable in `schema.prisma`).
