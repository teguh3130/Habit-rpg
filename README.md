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
Phase 1 (foundation) complete. See docs/.
