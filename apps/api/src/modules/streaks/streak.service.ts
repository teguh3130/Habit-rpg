import type { Prisma } from "@prisma/client";
import {
  DEFAULT_STREAK_HISTORY_DAYS,
  MAX_STREAK_HISTORY_DAYS,
  type StreakDayDto,
  type StreakHistoryDto,
  type StreakHistoryQuery,
  type StreakSummaryDto,
} from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { badRequest } from "../../lib/errors.js";
import {
  daysBetweenLocalDates,
  getLocalCalendarDate,
  localDateFromStr,
  shiftLocalDateStr,
  toLocalDateStr,
} from "../../lib/questPeriod.js";

export interface StreakState {
  currentStreak: number;
  bestStreak: number;
  lastQualifiedDateStr: string | null;
}

export interface StreakTransitionResult {
  nextCurrent: number;
  nextBest: number;
  nextLastQualifiedDateStr: string;
}

/**
 * Lazy evaluation of current streak against the user's current local date.
 * - If `lastQualifiedDateStr` is null or strictly before `yesterday`, the streak is broken (returns 0).
 * - Preserves `storedCurrentStreak` when `lastQualifiedDateStr` is yesterday, today,
 *   or in the future relative to `todayStr` (timezone PRESERVE rule).
 */
export function computeEffectiveCurrentStreak(
  storedCurrentStreak: number,
  lastQualifiedDateStr: string | null,
  todayStr: string,
): number {
  if (!lastQualifiedDateStr || storedCurrentStreak <= 0) return 0;
  const yesterdayStr = shiftLocalDateStr(todayStr, -1);
  if (lastQualifiedDateStr < yesterdayStr) return 0;
  return storedCurrentStreak;
}

/**
 * Evaluates the new `UserStreak` state when `todayStr` transitions from unqualified to qualified.
 * Enforces:
 * - Same-day idempotency (no double increment).
 * - Timezone PRESERVE (`lastQualifiedDateStr > todayStr`: keeps stored streak and `lastQualifiedDateStr`).
 * - Consecutive day (`lastQualifiedDateStr === yesterday`): increments by 1.
 * - Gap > 1 day or first qualification: resets current streak to 1.
 * - `bestStreak` is always `max(bestStreak, nextCurrent)` to satisfy `CHECK (best_streak >= current_streak)`.
 */
export function evaluateStreakTransition(
  state: StreakState,
  todayStr: string,
): StreakTransitionResult {
  const { currentStreak, bestStreak, lastQualifiedDateStr } = state;

  if (!lastQualifiedDateStr) {
    return {
      nextCurrent: 1,
      nextBest: Math.max(bestStreak, 1),
      nextLastQualifiedDateStr: todayStr,
    };
  }

  if (lastQualifiedDateStr === todayStr) {
    return {
      nextCurrent: currentStreak,
      nextBest: Math.max(bestStreak, currentStreak),
      nextLastQualifiedDateStr: lastQualifiedDateStr,
    };
  }

  // Timezone PRESERVE: user moved westward so todayStr < lastQualifiedDateStr.
  if (lastQualifiedDateStr > todayStr) {
    return {
      nextCurrent: currentStreak,
      nextBest: Math.max(bestStreak, currentStreak),
      nextLastQualifiedDateStr: lastQualifiedDateStr,
    };
  }

  const yesterdayStr = shiftLocalDateStr(todayStr, -1);
  const nextCurrent = lastQualifiedDateStr === yesterdayStr ? currentStreak + 1 : 1;
  return {
    nextCurrent,
    nextBest: Math.max(bestStreak, nextCurrent),
    nextLastQualifiedDateStr: todayStr,
  };
}

export interface RecordDailyStreakInput {
  userId: string;
  localDate: Date;
  localDateStr: string;
  dailyStreakTarget: number;
}

interface LockedUserStreakRow {
  id: string;
  current_streak: number;
  best_streak: number;
  last_qualified_date: Date | null;
}

/**
 * Records a completed DAILY quest into `StreakDay` and updates `UserStreak` inside the caller's
 * transaction. Acquires a per-user PostgreSQL row lock (`SELECT ... FOR UPDATE`) on `user_streaks`
 * BEFORE reading or modifying `streak_days` to prevent concurrent lost updates.
 */
export async function recordDailyQuestCompletionTx(
  tx: Prisma.TransactionClient,
  input: RecordDailyStreakInput,
): Promise<StreakSummaryDto> {
  const locked = await tx.$queryRaw<LockedUserStreakRow[]>`
    SELECT id, current_streak, best_streak, last_qualified_date
    FROM user_streaks
    WHERE user_id = ${input.userId}::uuid
    FOR UPDATE
  `;
  const userStreak = locked[0];
  if (!userStreak) {
    throw new Error("Account is missing its user_streak row");
  }

  const existingDay = await tx.streakDay.findUnique({
    where: { userId_localDate: { userId: input.userId, localDate: input.localDate } },
  });

  const requiredDailyQuests = existingDay ? existingDay.requiredDailyQuests : input.dailyStreakTarget;
  const completedDailyQuests = (existingDay?.completedDailyQuests ?? 0) + 1;
  const isQualified = Boolean(existingDay?.isQualified) || completedDailyQuests >= requiredDailyQuests;
  const newlyQualified = !existingDay?.isQualified && isQualified;

  if (!existingDay) {
    await tx.streakDay.create({
      data: {
        userId: input.userId,
        localDate: input.localDate,
        completedDailyQuests,
        requiredDailyQuests,
        isQualified,
      },
    });
  } else {
    await tx.streakDay.update({
      where: { id: existingDay.id },
      data: { completedDailyQuests, isQualified },
    });
  }

  let storedCurrent = userStreak.current_streak;
  let bestStreak = userStreak.best_streak;
  let lastQualifiedDateStr = userStreak.last_qualified_date
    ? toLocalDateStr(userStreak.last_qualified_date)
    : null;

  if (newlyQualified) {
    const transition = evaluateStreakTransition(
      { currentStreak: storedCurrent, bestStreak, lastQualifiedDateStr },
      input.localDateStr,
    );
    storedCurrent = transition.nextCurrent;
    bestStreak = transition.nextBest;
    lastQualifiedDateStr = transition.nextLastQualifiedDateStr;

    await tx.userStreak.update({
      where: { id: userStreak.id },
      data: {
        currentStreak: storedCurrent,
        bestStreak,
        lastQualifiedDate: localDateFromStr(lastQualifiedDateStr),
      },
    });
  }

  return {
    currentStreak: computeEffectiveCurrentStreak(storedCurrent, lastQualifiedDateStr, input.localDateStr),
    bestStreak,
    dailyStreakTarget: input.dailyStreakTarget,
    lastQualifiedDate: lastQualifiedDateStr,
    today: {
      localDate: input.localDateStr,
      completedDailyQuests,
      requiredDailyQuests,
      isQualified,
    },
  };
}

/**
 * Reads the authenticated user's current streak summary using lazy evaluation.
 * Never creates a `StreakDay` row or mutates database state.
 */
export async function getMyStreak(userId: string, now = new Date()): Promise<StreakSummaryDto> {
  const [profile, userStreak] = await Promise.all([
    prisma.profile.findUnique({ where: { userId }, select: { timezone: true, dailyStreakTarget: true } }),
    prisma.userStreak.findUnique({ where: { userId } }),
  ]);
  if (!profile) {
    throw new Error("Account is missing its profile row");
  }
  if (!userStreak) {
    throw new Error("Account is missing its user_streak row");
  }

  const cal = getLocalCalendarDate(now, profile.timezone);
  const todayRow = await prisma.streakDay.findUnique({
    where: { userId_localDate: { userId, localDate: cal.localDate } },
  });

  const lastQualifiedDateStr = userStreak.lastQualifiedDate
    ? toLocalDateStr(userStreak.lastQualifiedDate)
    : null;

  return {
    currentStreak: computeEffectiveCurrentStreak(userStreak.currentStreak, lastQualifiedDateStr, cal.localDateStr),
    bestStreak: userStreak.bestStreak,
    dailyStreakTarget: profile.dailyStreakTarget,
    lastQualifiedDate: lastQualifiedDateStr,
    today: {
      localDate: cal.localDateStr,
      completedDailyQuests: todayRow?.completedDailyQuests ?? 0,
      requiredDailyQuests: todayRow?.requiredDailyQuests ?? profile.dailyStreakTarget,
      isQualified: todayRow?.isQualified ?? false,
    },
  };
}

/**
 * Reads the authenticated user's `StreakDay` history within `[from, to]` (inclusive).
 * Defaults to the last 30 local days ending today; enforces a max span of 366 days.
 */
export async function getStreakHistory(
  userId: string,
  query: StreakHistoryQuery,
  now = new Date(),
): Promise<StreakHistoryDto> {
  const profile = await prisma.profile.findUnique({
    where: { userId },
    select: { timezone: true },
  });
  if (!profile) {
    throw new Error("Account is missing its profile row");
  }

  const cal = getLocalCalendarDate(now, profile.timezone);
  const toStr = query.to ?? cal.localDateStr;
  const fromStr = query.from ?? shiftLocalDateStr(toStr, -(DEFAULT_STREAK_HISTORY_DAYS - 1));

  if (fromStr > toStr) {
    throw badRequest("Invalid date range", [{ field: "from", message: "'from' must be on or before 'to'" }]);
  }
  if (daysBetweenLocalDates(fromStr, toStr) + 1 > MAX_STREAK_HISTORY_DAYS) {
    throw badRequest("Invalid date range", [
      { field: "to", message: `Range cannot exceed ${MAX_STREAK_HISTORY_DAYS} days` },
    ]);
  }

  const rows = await prisma.streakDay.findMany({
    where: {
      userId,
      localDate: {
        gte: localDateFromStr(fromStr),
        lte: localDateFromStr(toStr),
      },
    },
    orderBy: { localDate: "asc" },
  });

  const items: StreakDayDto[] = rows.map((r) => ({
    localDate: toLocalDateStr(r.localDate),
    completedDailyQuests: r.completedDailyQuests,
    requiredDailyQuests: r.requiredDailyQuests,
    isQualified: r.isQualified,
  }));

  return { from: fromStr, to: toStr, items };
}
