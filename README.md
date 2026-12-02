# Habit RPG
*Your Life. Your Adventure.*

Fantasy RPG habit tracker: web (React/Vite), Android (Expo), shared Express + PostgreSQL (Prisma) backend. pnpm monorepo.

## Requirements
Node 22+ (tested on 26), pnpm 10, PostgreSQL 15+ (needed from Phase 2).

## Commands
    pnpm install
    pnpm dev:api      # http://localhost:4000/api/v1/health
    pnpm dev:web      # http://localhost:5173
    pnpm dev:mobile   # Expo dev server
    pnpm typecheck; pnpm test

Copy `.env.example` to `.env` (never commit it). On Windows PowerShell with scripts disabled, use `pnpm.cmd` / `npm.cmd`.

## Status
Phases 1-3 complete (foundation, database, backend authentication; no auth UI yet). See docs/.

## Database setup
1. Install PostgreSQL 15+, create role `habit` and database `habit_rpg` (see docs/DATABASE.md).
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. `pnpm db:deploy` (apply migrations), `pnpm db:generate`, `pnpm db:seed`.



## API
See docs/API.md. Auth flow: register, login (header `X-Client-Platform: web|mobile`), refresh, logout. Run `pnpm db:deploy` after pulling to apply new migrations.
