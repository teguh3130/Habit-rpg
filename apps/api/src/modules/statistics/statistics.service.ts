import { Prisma, type QuestCategory, type QuestType } from "@prisma/client";
import {
  DEFAULT_STATISTICS_DAYS,
  MAX_STATISTICS_DAYS,
  QUEST_CATEGORIES,
  QUEST_TYPES,
  levelFromTotalXp,
  type ActivityDayDto,
  type ActivityStatisticsDto,
  type CharacterStatisticsDto,
  type ExperienceStatisticsDto,
  type OverviewStatisticsDto,
  type QuestCategoryCountsDto,
  type QuestStatisticsDto,
  type QuestTypeCountsDto,
  type StatisticsExperienceQuery,
  type StatisticsRangeQuery,
  type TodayDailyProgressDto,
  type XpSeriesPointDto,
} from "@habit-rpg/shared";
import { prisma } from "../../lib/db.js";
import { badRequest } from "../../lib/errors.js";
import {
  daysBetweenLocalDates,
  getLocalCalendarDate,
  getWeekStartDateStr,
  shiftLocalDateStr,
  type LocalCalendarDate,
} from "../../lib/questPeriod.js";
import { listAchievements } from "../achievements/achievement.service.js";
import { getMyStreak, getStreakHistory } from "../streaks/streak.service.js";

const TZ_BUFFER_MS = 15 * 3600_000;

async function loadUserContext(userId: string, now: Date) {
  const [profile, character] = await Promise.all([
    prisma.profile.findUnique({ where: { userId }, select: { timezone: true, dailyStreakTarget: true } }),
    prisma.character.findUnique({ where: { userId }, select: { totalXp: true } }),
  ]);
  if (!profile) throw new Error("Account is missing its profile row");
  if (!character) throw new Error("Account is missing its character row");
  const cal = getLocalCalendarDate(now, profile.timezone);
  return { profile, character, cal };
}

function resolveDateRange(
  fromParam: string | undefined,
  toParam: string | undefined,
  todayStr: string,
  defaultDays = DEFAULT_STATISTICS_DAYS,
) {
  const toStr = toParam ?? todayStr;
  const fromStr = fromParam ?? shiftLocalDateStr(toStr, -(defaultDays - 1));

  if (toStr > todayStr) {
    throw badRequest("Invalid date range", [{ field: "to", message: "'to' cannot be in the future" }]);
  }
  if (fromStr > toStr) {
    throw badRequest("Invalid date range", [{ field: "from", message: "'from' must be on or before 'to'" }]);
  }
  if (daysBetweenLocalDates(fromStr, toStr) + 1 > MAX_STATISTICS_DAYS) {
    throw badRequest("Invalid date range", [
      { field: "to", message: `Range cannot exceed ${MAX_STATISTICS_DAYS} days` },
    ]);
  }
  return { fromStr, toStr };
}

/** Pure UTC Monday week-start for a YYYY-MM-DD local calendar date string. */
function mondayWeekStartStr(localDateStr: string): string {
  const [y, m, d] = localDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const isoWeekday = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay();
  return shiftLocalDateStr(localDateStr, -(isoWeekday - 1));
}

async function queryDailyXpByLocalDate(
  userId: string,
  timeZone: string,
  fromStr: string,
  toStr: string,
): Promise<Map<string, number>> {
  const utcLower = new Date(Date.parse(`${fromStr}T00:00:00Z`) - TZ_BUFFER_MS);
  const utcUpper = new Date(Date.parse(`${toStr}T23:59:59.999Z`) + TZ_BUFFER_MS);

  const rows = await prisma.$queryRaw<Array<{ local_date: string; xp: number }>>`
    SELECT
      TO_CHAR((created_at AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS local_date,
      COALESCE(SUM(amount), 0)::int AS xp
    FROM xp_transactions
    WHERE user_id = ${userId}::uuid
      AND created_at >= ${utcLower}
      AND created_at <= ${utcUpper}
      AND (created_at AT TIME ZONE ${timeZone})::date >= ${fromStr}::date
      AND (created_at AT TIME ZONE ${timeZone})::date <= ${toStr}::date
    GROUP BY 1
    ORDER BY 1 ASC
  `;

  return new Map(rows.map((r) => [r.local_date, Number(r.xp)]));
}

function buildCharacterStats(totalXp: number): CharacterStatisticsDto {
  const lvl = levelFromTotalXp(totalXp);
  return {
    level: lvl.level,
    totalXp,
    currentLevelXp: lvl.xpIntoLevel,
    nextLevelXp: lvl.xpForNext,
    xpRemainingToNextLevel: lvl.xpForNext - lvl.xpIntoLevel,
    progressPercentage: Math.round(lvl.progress * 10_000) / 100,
  };
}

async function computeQuestStats(
  userId: string,
  cal: LocalCalendarDate,
  range?: { fromStr: string; toStr: string },
): Promise<QuestStatisticsDto> {
  const rangeFilter = range
    ? Prisma.sql`AND qc.local_date >= ${range.fromStr}::date AND qc.local_date <= ${range.toStr}::date`
    : Prisma.empty;

  const [activeCount, archivedCount, activeDailies, typeRows, catRows] = await Promise.all([
    prisma.quest.count({ where: { userId, archivedAt: null, isActive: true } }),
    prisma.quest.count({ where: { userId, archivedAt: { not: null } } }),
    prisma.quest.findMany({
      where: { userId, archivedAt: null, isActive: true, questType: "DAILY" },
      select: { id: true, schedule: true },
    }),
    prisma.$queryRaw<Array<{ quest_type: QuestType; cnt: number }>>`
      SELECT q.quest_type, COUNT(*)::int AS cnt
      FROM quest_completions qc
      JOIN quests q ON q.id = qc.quest_id
      WHERE qc.user_id = ${userId}::uuid
        ${rangeFilter}
      GROUP BY q.quest_type
    `,
    prisma.$queryRaw<Array<{ category: QuestCategory; cnt: number }>>`
      SELECT q.category, COUNT(*)::int AS cnt
      FROM quest_completions qc
      JOIN quests q ON q.id = qc.quest_id
      WHERE qc.user_id = ${userId}::uuid
        ${rangeFilter}
      GROUP BY q.category
    `,
  ]);

  const byType = Object.fromEntries(QUEST_TYPES.map((t) => [t, 0])) as QuestTypeCountsDto;
  let totalCompleted = 0;
  for (const r of typeRows) {
    byType[r.quest_type] = Number(r.cnt);
    totalCompleted += Number(r.cnt);
  }

  const byCategory = Object.fromEntries(QUEST_CATEGORIES.map((c) => [c, 0])) as QuestCategoryCountsDto;
  for (const r of catRows) {
    byCategory[r.category] = Number(r.cnt);
  }

  const scheduledTodayIds = activeDailies
    .filter((q) => {
      const sched = (q.schedule && typeof q.schedule === "object" ? q.schedule : {}) as Record<string, unknown>;
      const days = Array.isArray(sched.daysOfWeek) ? (sched.daysOfWeek as number[]) : undefined;
      return !days || days.length === 0 || days.includes(cal.isoWeekday);
    })
    .map((q) => q.id);

  let todayDailyProgress: TodayDailyProgressDto;
  if (scheduledTodayIds.length === 0) {
    todayDailyProgress = { completed: 0, scheduled: 0, completionRate: null };
  } else {
    const completed = await prisma.questCompletion.count({
      where: { userId, questId: { in: scheduledTodayIds }, periodKey: cal.localDateStr },
    });
    todayDailyProgress = {
      completed,
      scheduled: scheduledTodayIds.length,
      completionRate: Math.round((completed / scheduledTodayIds.length) * 10_000) / 100,
    };
  }

  return {
    activeCount,
    archivedCount,
    totalCompleted,
    byType,
    byCategory,
    todayDailyProgress,
  };
}

export async function getOverviewStatistics(
  userId: string,
  now = new Date(),
): Promise<OverviewStatisticsDto> {
  const { profile, character, cal } = await loadUserContext(userId, now);
  const weekStartStr = getWeekStartDateStr(cal, 1);
  const monthStartStr = `${cal.localDateStr.slice(0, 7)}-01`;
  const minStartStr = monthStartStr < weekStartStr ? monthStartStr : weekStartStr;

  const [streak, xpMap, quests, allAchievements] = await Promise.all([
    getMyStreak(userId, now),
    queryDailyXpByLocalDate(userId, profile.timezone, minStartStr, cal.localDateStr),
    computeQuestStats(userId, cal),
    listAchievements(userId),
  ]);

  let xpThisWeek = 0;
  let xpThisMonth = 0;
  for (const [dateStr, xp] of xpMap) {
    if (dateStr >= weekStartStr) xpThisWeek += xp;
    if (dateStr >= monthStartStr) xpThisMonth += xp;
  }

  const unlockedList = allAchievements
    .filter((a) => a.unlocked)
    .sort((a, b) => (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? ""));

  return {
    character: buildCharacterStats(character.totalXp),
    streak,
    xp: {
      today: xpMap.get(cal.localDateStr) ?? 0,
      thisWeek: xpThisWeek,
      thisMonth: xpThisMonth,
      total: character.totalXp,
    },
    quests,
    achievements: {
      total: allAchievements.length,
      unlocked: unlockedList.length,
      locked: allAchievements.length - unlockedList.length,
      recentUnlocked: unlockedList.slice(0, 5),
    },
  };
}

export async function getQuestStatistics(
  userId: string,
  query: StatisticsRangeQuery,
  now = new Date(),
): Promise<QuestStatisticsDto> {
  const { cal } = await loadUserContext(userId, now);
  const range =
    query.from || query.to
      ? resolveDateRange(query.from, query.to, cal.localDateStr)
      : undefined;
  return computeQuestStats(userId, cal, range);
}

export async function getExperienceStatistics(
  userId: string,
  query: StatisticsExperienceQuery,
  now = new Date(),
): Promise<ExperienceStatisticsDto> {
  const { profile, cal } = await loadUserContext(userId, now);
  const { fromStr, toStr } = resolveDateRange(query.from, query.to, cal.localDateStr);
  const xpMap = await queryDailyXpByLocalDate(userId, profile.timezone, fromStr, toStr);

  const series: XpSeriesPointDto[] = [];
  let totalXpInRange = 0;

  if (query.granularity === "daily") {
    const totalDays = daysBetweenLocalDates(fromStr, toStr) + 1;
    for (let i = 0; i < totalDays; i++) {
      const d = shiftLocalDateStr(fromStr, i);
      const xp = xpMap.get(d) ?? 0;
      totalXpInRange += xp;
      series.push({ periodStart: d, xp });
    }
  } else {
    const weeklyMap = new Map<string, number>();
    for (const [d, xp] of xpMap) {
      const wk = mondayWeekStartStr(d);
      weeklyMap.set(wk, (weeklyMap.get(wk) ?? 0) + xp);
      totalXpInRange += xp;
    }
    let cur = mondayWeekStartStr(fromStr);
    const endWk = mondayWeekStartStr(toStr);
    while (cur <= endWk) {
      series.push({ periodStart: cur, xp: weeklyMap.get(cur) ?? 0 });
      cur = shiftLocalDateStr(cur, 7);
    }
  }

  return {
    from: fromStr,
    to: toStr,
    granularity: query.granularity,
    totalXpInRange,
    series,
  };
}

export async function getActivityStatistics(
  userId: string,
  query: StatisticsRangeQuery,
  now = new Date(),
): Promise<ActivityStatisticsDto> {
  const { profile, cal } = await loadUserContext(userId, now);
  const { fromStr, toStr } = resolveDateRange(query.from, query.to, cal.localDateStr);

  const [completionRows, xpMap, streakHistory] = await Promise.all([
    prisma.$queryRaw<Array<{ local_date: string; cnt: number }>>`
      SELECT TO_CHAR(local_date, 'YYYY-MM-DD') AS local_date, COUNT(*)::int AS cnt
      FROM quest_completions
      WHERE user_id = ${userId}::uuid
        AND local_date >= ${fromStr}::date
        AND local_date <= ${toStr}::date
      GROUP BY local_date
    `,
    queryDailyXpByLocalDate(userId, profile.timezone, fromStr, toStr),
    getStreakHistory(userId, { from: fromStr, to: toStr }, now),
  ]);

  const completionMap = new Map(completionRows.map((r) => [r.local_date, Number(r.cnt)]));
  const streakMap = new Map(streakHistory.items.map((s) => [s.localDate, s]));

  const totalDays = daysBetweenLocalDates(fromStr, toStr) + 1;
  const days: ActivityDayDto[] = [];
  let qualifiedDays = 0;

  for (let i = 0; i < totalDays; i++) {
    const d = shiftLocalDateStr(fromStr, i);
    const s = streakMap.get(d);
    const isQualified = s?.isQualified ?? false;
    if (isQualified) qualifiedDays++;

    days.push({
      localDate: d,
      questsCompleted: completionMap.get(d) ?? 0,
      xpEarned: xpMap.get(d) ?? 0,
      dailyQuestsCompleted: s?.completedDailyQuests ?? 0,
      dailyTarget: s?.requiredDailyQuests ?? profile.dailyStreakTarget,
      isQualified,
    });
  }

  return {
    from: fromStr,
    to: toStr,
    qualifiedDays,
    totalDays,
    qualificationRate: Math.round((qualifiedDays / totalDays) * 10_000) / 100,
    days,
  };
}
