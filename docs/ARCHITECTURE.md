# Architecture
- Monorepo (pnpm): apps/api (Express modular monolith, Zod), apps/web (React+Vite+Tailwind v4+TanStack Query), apps/mobile (Expo Router), packages/shared (types, constants, XP/level logic; consumed as TS source), packages/config (tsconfig base).
- Decisions: shared package exported as source (no build step); `node-linker=hoisted` for Metro compatibility; React pinned to 19.3.0 via pnpm override to avoid duplicate React copies between web and Expo.
- API response envelope: `{success, data}` / `{success:false, error:{code,message}}`.
- Auth, DB and business logic arrive in Phase 2 and live only in the API.
