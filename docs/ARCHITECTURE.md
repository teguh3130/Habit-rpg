# Architecture
- Monorepo (pnpm): apps/api (Express modular monolith, Zod), apps/web (React+Vite+Tailwind v4+TanStack Query), apps/mobile (Expo Router), packages/shared (types, constants, XP/level logic; consumed as TS source), packages/config (tsconfig base).
- Decisions: shared package exported as source (no build step); `node-linker=hoisted` for Metro compatibility; React pinned to 19.3.0 via pnpm override to avoid duplicate React copies between web and Expo.
- API response envelope: `{success, data}` / `{success:false, error:{code,message}}`.
- Auth, DB and business logic arrive in Phase 2 and live only in the API.

## Authentication (Phase 3)
**Modules** (`apps/api/src`): `config/env.ts` (validated env), `lib/{password,tokens,db,errors,http}.ts`, `middleware/{authenticate,clientTransport,rateLimit,validate,errorHandler}.ts`, `modules/auth`, `modules/users`. Request schemas live in `packages/shared/src/auth.ts` and are re-validated by the API.

**Passwords**: Argon2id (19 MiB, t=2, p=1). Login on an unknown email runs a dummy verification so timing and message match a wrong password.

**Access token**: JWT HS256 signed with `JWT_ACCESS_SECRET` (>= 32 chars, from env), claims `sub`, `iss`, `aud`, `iat`, `exp` (15 min). Verification pins algorithm, issuer, audience and expiry. `requireAuth` is the only source of `req.auth.userId`; ids in bodies, queries or headers are never trusted. `assertOwner` returns 404 for records of other users.

**Refresh token**: 256-bit CSPRNG value, only its SHA-256 is stored in `refresh_tokens` (`token_hash`). Each login starts a *family* (`family_id`). Refresh is rotation: an atomic compare-and-set marks the presented row `rotated_at` and a new row in the same family is created. Presenting a rotated token again (theft or race) revokes the whole family (`REFRESH_TOKEN_REUSED`). Logout revokes the family; `logout-all` revokes every token of the user. Tokens expire after `REFRESH_TOKEN_TTL_DAYS`.

**Transport** (one system, two carriers, selected by `X-Client-Platform`):
- Web: refresh token in cookie `hr_refresh` (HttpOnly, `SameSite=Strict`, `Secure` in production, `Path=/api/v1/auth`). Never exposed to JavaScript. CSRF defence: required custom header (forces a CORS preflight, which only `WEB_ORIGIN` passes) plus exact `Origin` match; CORS allows one explicit origin with credentials. The access token is kept in memory by the web app.
- Android: refresh token in JSON body, stored in Expo SecureStore; cookies are ignored. Only backend endpoints exist so far; the mobile integration is a later phase.

**Abuse controls**: per-IP rate limits on register/login/refresh (in-memory; use a shared store such as Redis if the API is ever scaled to several instances), 100 kB body limit, helmet, generic errors with no stack traces. Set `TRUST_PROXY` when behind a reverse proxy so IPs are correct.

**Decisions and trade-offs**
- Register reveals duplicate emails (409, generic wording). Without email verification there is no other way to tell a user; it is rate limited. Revisit when email delivery exists (respond identically and email the owner).
- Two simultaneous refreshes with one token count as reuse and end the session; clients must serialise refresh calls.
- Expired/revoked rows are not purged yet (a cleanup job is future work).
- **Email verification and password reset are not implemented**: no email provider is configured, so no fake endpoints exist. Needed later: an email provider (SMTP or API) and a `one_time_tokens` table (user_id, purpose, token_hash, expires_at, consumed_at) following the same hash-only pattern. Not added now because nothing would use it.
