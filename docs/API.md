# API Reference (Phase 3: auth and account)

Base URL: `http://localhost:4000/api/v1`. JSON in, JSON out.

Success: `{ "success": true, "data": ... }`  Error: `{ "success": false, "error": { "code": "...", "message": "...", "details"?: [...] } }`

## Client platform header (all `/auth` calls except register)
| Header | Meaning |
|---|---|
| `X-Client-Platform: web` + `Origin: <WEB_ORIGIN>` | Browser. Refresh token travels in an HttpOnly cookie (`hr_refresh`). Missing header or wrong Origin gives `403 CSRF_REJECTED`. Browsers send `Origin` automatically. |
| `X-Client-Platform: mobile` | Android/Expo. Refresh token is returned in the JSON body and sent back in the body; store it in Expo SecureStore. Cookies are ignored. |

Authenticated routes use `Authorization: Bearer <accessToken>` (15 min by default).

## Endpoints

### `GET /health` -> 200
`{ "success": true, "data": { "status": "ok", "service": "habit-rpg-api", "time": "..." } }`

### `POST /auth/register`  (rate limit: 10/hour/IP)
Body: `{ "email", "password", "displayName", "characterName", "timezone"? }`
- email: valid, trimmed and lowercased. password: 10-128 chars, at least one letter and one digit. displayName / characterName: 2-40 chars. timezone: optional IANA name (default `UTC`).
- Server-set defaults: `dailyStreakTarget` 3, `theme` `DARK_FANTASY`, `totalXp` 0 (level 1), streak 0. Client attempts to set id, XP or verification status are ignored.
- 201 `{ "user": <User> }` (no session; call login next). 400 `VALIDATION_ERROR`. 409 `EMAIL_UNAVAILABLE`. 429 `RATE_LIMITED`.

### `POST /auth/login`  (rate limit: 10/15 min/IP)
Body: `{ "email", "password" }`
- 200 `{ accessToken, accessTokenExpiresAt, refreshToken?, user }`. `refreshToken` is present for `mobile` only; for `web` it is the cookie.
- 401 `INVALID_CREDENTIALS` (identical for unknown email and wrong password). 403 `CSRF_REJECTED`. 429.

### `POST /auth/refresh`  (rate limit: 60/15 min/IP)
Web: cookie, empty body. Mobile: `{ "refreshToken": "..." }`.
- 200 same shape as login; the refresh token is rotated (the old one is single-use).
- 401 `INVALID_REFRESH_TOKEN` (unknown, revoked, expired, missing) or `REFRESH_TOKEN_REUSED` (an already-rotated token was presented: the whole session is revoked). 403 / 429 as above.

### `POST /auth/logout`
Web: cookie. Mobile: `{ "refreshToken" }`. Revokes that session and clears the cookie. Always 200 `{ "loggedOut": true }` (idempotent).

### `POST /auth/logout-all`  (Bearer required)
Revokes every refresh token of the caller. 200 `{ "revokedSessions": n }`. 401 without a valid access token.

### `GET /users/me`  (Bearer required)
200 `<User>`; 401 `UNAUTHENTICATED` / `INVALID_ACCESS_TOKEN`.

```json
{ "success": true, "data": {
  "id": "uuid", "email": "aria@example.com", "emailVerifiedAt": null, "createdAt": "2026-12-02T03:00:00.000Z",
  "profile": { "displayName": "Aria", "timezone": "UTC", "dailyStreakTarget": 3, "theme": "DARK_FANTASY" },
  "character": { "characterName": "Aria the Bold", "avatarId": null, "totalXp": 0, "level": 1, "xpIntoLevel": 0, "xpForNextLevel": 100 }
} }
```
`level`, `xpIntoLevel`, `xpForNextLevel` are derived server-side from `totalXp`. `passwordHash` and token hashes are never returned.

## Example (mobile transport)
```bash
curl -X POST http://localhost:4000/api/v1/auth/register -H "Content-Type: application/json" \
  -d '{"email":"aria@example.com","password":"<a-strong-password-1>","displayName":"Aria","characterName":"Aria the Bold"}'

curl -X POST http://localhost:4000/api/v1/auth/login -H "Content-Type: application/json" -H "X-Client-Platform: mobile" \
  -d '{"email":"aria@example.com","password":"<a-strong-password-1>"}'
# -> { "success": true, "data": { "accessToken": "<jwt>", "refreshToken": "<opaque>", ... } }

curl http://localhost:4000/api/v1/users/me -H "Authorization: Bearer <jwt>"
```

## Other error codes
`INVALID_JSON` 400, `PAYLOAD_TOO_LARGE` 413 (body limit 100 kB), `NOT_FOUND` 404, `INTERNAL_ERROR` 500 (generic message; details only in server logs, never tokens).

## Not implemented yet
Email verification and password reset (no email provider is configured; see ARCHITECTURE.md). `emailVerifiedAt` stays `null`.
