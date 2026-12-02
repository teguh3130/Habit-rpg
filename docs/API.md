# API Reference (Phases 3-4)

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
- `email`: valid, trimmed and lowercased. `password`: 10-128 chars, at least one letter and one digit. `displayName` / `characterName`: 2-40 chars. `timezone`: optional IANA name (default `UTC`).
- Server-set defaults: `dailyStreakTarget` 3, `theme` `dark-fantasy`, `totalXp` 0 (level 1), streak 0. Client attempts to set id, XP or verification status are ignored.
- 201 `{ "user": <User> }` (no session; call login next). 400 `VALIDATION_ERROR`. 409 `EMAIL_UNAVAILABLE`. 429 `RATE_LIMITED`.

### `POST /auth/login`  (rate limit: 10/15 min/IP)
Body: `{ "email", "password" }`
- 200 `{ accessToken, accessTokenExpiresAt, refreshToken?, user }`. `refreshToken` is present for `mobile` only; for `web` it is the cookie.
- 401 `INVALID_CREDENTIALS` (identical for unknown email and wrong password). 403 `CSRF_REJECTED`. 429.

### `POST /auth/refresh`  (rate limit: 60/15 min/IP)
Web: cookie, empty body. Mobile: `{ "refreshToken": "..." }`.
- 200 same shape as login; the refresh token is rotated (the old one is single-use).
- 401 `INVALID_REFRESH_TOKEN` or `REFRESH_TOKEN_REUSED` (revokes whole session family). 403 / 429.

### `POST /auth/logout`
Web: cookie. Mobile: `{ "refreshToken" }`. Revokes that session and clears the cookie. Always 200 `{ "loggedOut": true }` (idempotent).

### `POST /auth/logout-all`  (Bearer required)
Revokes every refresh token of the caller. 200 `{ "revokedSessions": n }`. 401 without a valid access token.

---

### `GET /users/me`  (Bearer required)
200 `<User>`; 401 `UNAUTHENTICATED` / `INVALID_ACCESS_TOKEN`.

```json
{ "success": true, "data": {
  "id": "uuid", "email": "aria@example.com", "emailVerifiedAt": null,
  "displayName": "Aria", "timezone": "UTC", "dailyStreakTarget": 3, "theme": "dark-fantasy",
  "character": {
    "id": "uuid", "characterName": "Aria the Bold", "avatarId": null,
    "totalXp": 0, "level": 1, "currentLevelXp": 0, "nextLevelXp": 100, "progressToNextLevel": 0
  },
  "createdAt": "2026-12-02T03:00:00.000Z"
} }
```
`passwordHash` and token hashes are never returned.

### `PATCH /users/me`  (Bearer required)
Partial update (at least one field; unknown keys such as `email`, `userId`, `totalXp` return `400 VALIDATION_ERROR`):
- `displayName`: 2-40 chars, trimmed.
- `timezone`: valid IANA timezone name (e.g. `Asia/Jakarta`, `Asia/Makassar`, `Asia/Jayapura`, `UTC`; numeric offsets like `+07:00` are rejected).
- `dailyStreakTarget`: integer `1..20`. Only affects future streak days; historical `streak_days` rows are untouched.
- `theme`: `"dark-fantasy" | "light-fantasy" | "system"`.
- 200 `<User>`. 400 `VALIDATION_ERROR`. 401.

---

### `GET /characters/me`  (Bearer required)
200 `<Character>`. Level, `currentLevelXp`, `nextLevelXp` (`100 * level`), and `progressToNextLevel` are derived server-side from `totalXp`.

### `PATCH /characters/me`  (Bearer required)
Partial update (at least one field; `totalXp` and `level` are rejected with `400 VALIDATION_ERROR`):
- `characterName`: 2-40 chars, trimmed.
- `avatarId`: valid active `AVATAR` cosmetic `code` (or `null` to clear).
- 200 `<Character>`. 400 `BAD_REQUEST` / `VALIDATION_ERROR`. 403 `AVATAR_LOCKED` (if character level < item `requiredLevel`). 401.

---

### `GET /quest-templates`  (Bearer required)
Lists active built-in quest templates.
Query params:
- `category`: `LEARNING | HEALTH_FITNESS | CREATIVITY | READING | PRODUCTIVITY | PERSONAL_DEVELOPMENT`
- `questType`: `DAILY | WEEKLY | MAIN`
- `q`: case-insensitive title search (1-80 chars)
- `page` (default `1`), `pageSize` (default `20`, max `50`)
- 200 `{ items: QuestTemplate[], page, pageSize, total, totalPages }`.

---

### `GET /quests`  (Bearer required)
Lists quests owned by the authenticated user.
Query params:
- `status`: `"active"` (default) | `"inactive"` | `"archived"` | `"all"`
- `questType`, `category`, `q`, `page`, `pageSize` (max `50`)
- 200 `{ items: Quest[], page, pageSize, total, totalPages }`.

### `POST /quests`  (Bearer required)
Creates a quest for the authenticated user (max `200` non-archived quests per user). Never awards XP.
Two modes:
1. **Built-in from template**: `{ "templateId": "uuid", "schedule"?: ... }` — copies `title`, `description`, `category`, `xpReward`, `questType` from the active template. Returns `404` if template missing/inactive, `409 TEMPLATE_ALREADY_ADOPTED` if user already has an active quest for that template.
2. **Custom quest**: `{ "title", "description"?, "category", "xpReward", "questType", "schedule"? }`
   - `title`: 1-80 chars. `description`: 0-500 chars. `xpReward`: integer `1..500`.
   - `schedule` (optional, validated per `questType`):
     - `DAILY`: `{ daysOfWeek?: number[] }` (1=Mon..7=Sun)
     - `WEEKLY`: `{ weekStartsOn?: number }` (1..7)
     - `MAIN`: `{ dueDate?: "YYYY-MM-DD" }`
- 201 `<Quest>`. 400 `VALIDATION_ERROR`. 409 `QUEST_LIMIT_REACHED` / `TEMPLATE_ALREADY_ADOPTED`.

### `GET /quests/:id`  (Bearer required)
200 `<Quest>`. Returns `404 NOT_FOUND` if the quest does not exist or belongs to another user.

### `PATCH /quests/:id`  (Bearer required)
Updates `{ title?, description?, category?, xpReward?, questType?, schedule?, isActive? }` on caller's non-archived quest.
- 404 if not found or owned by another user.
- 409 `QUEST_ARCHIVED` if already archived.
- 409 `QUEST_HAS_HISTORY` if `completionCount > 0` and caller tries to change `category` or `questType`.

### `DELETE /quests/:id`  (Bearer required)
Soft-archives the quest (`archivedAt = now`, `isActive = false`), preserving all completion history and XP transactions. Idempotent.
- 200 `<Quest>`. 404 if not found or owned by another user.

### `POST /quests/:id/complete`  (Bearer required)
Completes the caller's quest for the current period and atomically records `QuestCompletion`, `XpTransaction`, and `Character.totalXp` increment.
- **Request body:** empty (`{}` or omitted). Unknown fields (`userId`, `xpAwarded`, `totalXp`, `completedAt`, `periodKey`, `localDate`, etc.) are rejected with `400 VALIDATION_ERROR`.
- **Timezone & Period Key:** computed server-side from `Profile.timezone` (IANA) and current server time:
  - `DAILY`: local date `YYYY-MM-DD`. If `schedule.daysOfWeek` is set and today's ISO weekday is not included, returns `409 QUEST_NOT_SCHEDULED_TODAY`.
  - `WEEKLY`: local `YYYY-MM-DD` of the week start (`schedule.weekStartsOn`, default `1` = Monday).
  - `MAIN`: fixed `"MAIN"` (completable once; `schedule.dueDate` is informational only and does not block late completion).
- **200 OK:**
  ```json
  { "success": true, "data": {
    "quest": { "...": "QuestDto (completionCount incremented)" },
    "completion": { "id": "uuid", "questId": "uuid", "periodKey": "2026-12-02", "localDate": "2026-12-02", "completedAt": "2026-12-02T04:30:00.000Z", "xpAwarded": 30 },
    "xp": { "awarded": 30, "totalXp": 130, "level": 2, "previousLevel": 1, "leveledUp": true, "currentLevelXp": 30, "nextLevelXp": 200, "progressToNextLevel": 0.15 },
    "streak": {
      "currentStreak": 1, "bestStreak": 1, "dailyStreakTarget": 3, "lastQualifiedDate": "2026-12-02",
      "today": { "localDate": "2026-12-02", "completedDailyQuests": 3, "requiredDailyQuests": 3, "isQualified": true }
    },
    "unlockedAchievements": [],
    "unlockedCosmetics": []
  } }
  ```
  Note: `streak` is included **only** when the completed quest has `questType: "DAILY"` (`WEEKLY` and `MAIN` omit `streak` and do not affect streaks). `unlockedAchievements` and `unlockedCosmetics` list only items newly unlocked during this completion (and generate corresponding `notifications` rows atomically).

---

### `GET /streaks/me`  (Bearer required)
Returns the caller's streak summary evaluated against `Profile.timezone` without creating a `StreakDay` row.
- **Lazy evaluation:** if `lastQualifiedDate` is older than yesterday, `currentStreak` is returned as `0` without mutating `bestStreak` or historical `StreakDay` rows.
- **Timezone PRESERVE:** if changing timezone causes `today.localDate < lastQualifiedDate`, the stored streak and `lastQualifiedDate` are preserved.
- **Target SNAPSHOT:** `today.requiredDailyQuests` uses the `StreakDay` snapshot if already created today, otherwise `Profile.dailyStreakTarget`.
- **200 OK:** `{ currentStreak, bestStreak, dailyStreakTarget, lastQualifiedDate, today: { localDate, completedDailyQuests, requiredDailyQuests, isQualified } }`.

### `GET /streaks/history`  (Bearer required)
Returns `StreakDay` records for the caller ordered ascending by `localDate`.
- Query params: `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`). Defaults to the last 30 local days ending today; maximum span is 366 days (`from <= to`).
- **200 OK:** `{ from, to, items: [{ localDate, completedDailyQuests, requiredDailyQuests, isQualified }] }`.
- **400 `VALIDATION_ERROR`** on invalid dates, `from > to`, or range > 366 days.

## Other error codes
`INVALID_JSON` 400, `PAYLOAD_TOO_LARGE` 413 (body limit 100 kB), `NOT_FOUND` 404, `INTERNAL_ERROR` 500.

---

### `GET /achievements`  (Bearer required)
Returns all active achievements with caller's unlock status and server-computed progress:
- **200 OK:** `{ items: [{ id, code, name, description, icon, conditionType, conditionValue, conditionCategory, unlocked, unlockedAt, progress: { current, target } }] }`.

### `GET /achievements/me`  (Bearer required)
Returns only the caller's unlocked achievements (`{ items }`).

---

### `GET /cosmetics`  (Bearer required)
Returns the active cosmetic catalog with caller's `unlocked`, `unlockedAt`, and `equipped` flags.
- Optional query param: `itemType` (`AVATAR | PROFILE_FRAME | TITLE | BADGE | DECORATION`).
- **200 OK:** `{ items: [{ id, code, name, description, itemType, assetPath, requiredLevel, unlocked, unlockedAt, equipped }] }`.

### `GET /cosmetics/me`  (Bearer required)
Returns caller's equipped slots and unlocked cosmetics (`{ equipped: { avatarId, frameId, titleId, badgeId, decorationId }, items }`).
- Level 1 starter cosmetics (`avatar_wanderer`, `title_novice`) are unlocked automatically on registration.

### `PATCH /cosmetics/equip`  (Bearer required)
Equips or unequips (`code: null`) a cosmetic on a character slot. Visual only.
- Body: `{ "slot": "avatar | frame | title | badge | decoration", "code": "string | null" }`
- **200 OK:** `{ equipped: { avatarId, frameId, titleId, badgeId, decorationId } }`.
- **Errors:** `400 VALIDATION_ERROR` / `BAD_REQUEST` (unknown/inactive cosmetic or slot/itemType mismatch), `403 COSMETIC_LOCKED` (not unlocked or level too low).

---

### `GET /statistics/overview`  (Bearer required)
Returns character level/XP progress, streak summary, XP (`today`, `thisWeek`, `thisMonth`, `total` in caller's `Profile.timezone`), quest counts (including archived in historical totals, plus `todayDailyProgress`), and achievement summary (`total`, `unlocked`, `locked`, `recentUnlocked`).

### `GET /statistics/quests`  (Bearer required)
Returns `{ activeCount, archivedCount, totalCompleted, byType, byCategory, todayDailyProgress }`.
- Optional query params: `from`, `to` (`YYYY-MM-DD`, max 366 days, `to <= today`). When omitted, completion totals cover full history.

### `GET /statistics/experience`  (Bearer required)
Returns `{ from, to, granularity, totalXpInRange, series: [{ periodStart, xp }] }` derived from `XpTransaction` in caller's `Profile.timezone`.
- Query params: `from?`, `to?` (default last 30 days ending today, max 366 days, `to <= today`), `granularity?` (`"daily"` default | `"weekly"`, Monday-start).

### `GET /statistics/activity`  (Bearer required)
Returns `{ from, to, qualifiedDays, totalDays, qualificationRate, days: [{ localDate, questsCompleted, xpEarned, dailyQuestsCompleted, dailyTarget, isQualified }] }`.
- Query params: `from?`, `to?` (default last 30 days ending today, max 366 days, `to <= today`).

## Not implemented yet
Email verification, password reset, and notifications list/read endpoints.
