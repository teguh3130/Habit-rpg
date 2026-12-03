import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  MAX_STATISTICS_DAYS,
  QUEST_CATEGORIES,
  QUEST_CATEGORY_LABELS,
  type ExperienceGranularity,
} from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { ActivityCalendar } from "../components/statistics/ActivityCalendar";
import { ExperienceChart } from "../components/statistics/ExperienceChart";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Panel } from "../components/ui/Panel";
import { ProgressBar } from "../components/ui/ProgressBar";
import { api } from "../lib/api";
import {
  diffIsoDaysInclusive,
  getMonthCalendarMeta,
  getUserLocalDateInfo,
  shiftIsoDate,
} from "../lib/date";

type RangePreset = "7D" | "30D" | "90D" | "CUSTOM";

export function StatisticsPage() {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? "UTC";

  const dateInfo = useMemo(() => getUserLocalDateInfo(timeZone), [timeZone]);
  const todayStr = dateInfo.localDateStr;

  const [preset, setPreset] = useState<RangePreset>("30D");
  const [customFrom, setCustomFrom] = useState(() => shiftIsoDate(todayStr, -29));
  const [customTo, setCustomTo] = useState(() => todayStr);
  const [granularity, setGranularity] = useState<ExperienceGranularity>("daily");

  // Activity Calendar month state in user's local timezone
  const [calYear, setCalYear] = useState(() => Number(todayStr.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(todayStr.slice(5, 7)));

  const { from, to, rangeError } = useMemo(() => {
    if (preset === "7D") {
      return { from: shiftIsoDate(todayStr, -6), to: todayStr, rangeError: null };
    }
    if (preset === "30D") {
      return { from: shiftIsoDate(todayStr, -29), to: todayStr, rangeError: null };
    }
    if (preset === "90D") {
      return { from: shiftIsoDate(todayStr, -89), to: todayStr, rangeError: null };
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(customFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(customTo)) {
      return { from: customFrom, to: customTo, rangeError: "Dates must use YYYY-MM-DD format." };
    }
    if (customFrom > customTo) {
      return { from: customFrom, to: customTo, rangeError: "'From' date must be on or before 'To' date." };
    }
    if (customTo > todayStr) {
      return { from: customFrom, to: customTo, rangeError: "Cannot select a future date." };
    }
    const days = diffIsoDaysInclusive(customFrom, customTo);
    if (days > MAX_STATISTICS_DAYS) {
      return {
        from: customFrom,
        to: customTo,
        rangeError: `Date range cannot exceed ${MAX_STATISTICS_DAYS} days.`,
      };
    }
    return { from: customFrom, to: customTo, rangeError: null };
  }, [preset, customFrom, customTo, todayStr]);

  const monthMeta = useMemo(() => getMonthCalendarMeta(calYear, calMonth), [calYear, calMonth]);
  const currentYear = Number(todayStr.slice(0, 4));
  const currentMonth = Number(todayStr.slice(5, 7));
  const canGoNextMonth = calYear < currentYear || (calYear === currentYear && calMonth < currentMonth);
  const activityTo = monthMeta.monthEnd > todayStr ? todayStr : monthMeta.monthEnd;

  const overviewQuery = useQuery({
    queryKey: ["statistics", "overview"],
    queryFn: () => api.getStatisticsOverview(),
    enabled: Boolean(user),
  });

  const questsStatsQuery = useQuery({
    queryKey: ["statistics", "quests", from, to],
    queryFn: () => api.getStatisticsQuests(from, to),
    enabled: Boolean(user) && !rangeError,
  });

  const experienceQuery = useQuery({
    queryKey: ["statistics", "experience", from, to, granularity],
    queryFn: () => api.getStatisticsExperience(from, to, granularity),
    enabled: Boolean(user) && !rangeError,
  });

  const activityQuery = useQuery({
    queryKey: ["statistics", "activity", monthMeta.monthStart, activityTo],
    queryFn: () => api.getStatisticsActivity(monthMeta.monthStart, activityTo),
    enabled: Boolean(user),
  });

  if (!user) return null;

  const overview = overviewQuery.data;
  const questStats = questsStatsQuery.data;
  const maxCategoryCount = Math.max(
    1,
    ...QUEST_CATEGORIES.map((c) => questStats?.byCategory[c] ?? 0),
  );

  const handlePrevMonth = () => {
    if (calMonth === 1) {
      setCalYear((y) => y - 1);
      setCalMonth(12);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (calMonth === 12) {
      setCalYear((y) => y + 1);
      setCalMonth(1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-ornate)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
            Adventurer&apos;s Chronicle
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            Statistics &amp; Activity
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Local time zone: <span className="font-medium text-[var(--text-primary)]">{timeZone}</span> &middot; Today: {todayStr}
          </p>
        </div>
        <Badge tone="gold">
          <span className="tabular-nums">{from} → {to}</span>
        </Badge>
      </section>

      {/* Date Range Filter */}
      <section
        aria-label="Date Range Filter"
        className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Preset Date Ranges">
            {(
              [
                { value: "7D", label: "Last 7 Days" },
                { value: "30D", label: "Last 30 Days" },
                { value: "90D", label: "Last 90 Days" },
                { value: "CUSTOM", label: "Custom Range" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={preset === opt.value}
                onClick={() => setPreset(opt.value)}
                className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                  preset === opt.value
                    ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {preset === "CUSTOM" && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span>From</span>
                <input
                  type="date"
                  aria-label="From date"
                  max={todayStr}
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <span>To</span>
                <input
                  type="date"
                  aria-label="To date"
                  max={todayStr}
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                />
              </label>
            </div>
          )}
        </div>

        {rangeError && (
          <p role="alert" className="text-xs text-[var(--accent-crimson)]">
            {rangeError}
          </p>
        )}
      </section>

      {/* Overview */}
      <Panel eyebrow="Summary" title="Adventurer Overview">
        {overviewQuery.isLoading ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">Loading overview statistics…</p>
        ) : overviewQuery.isError || !overview ? (
          <div className="space-y-3 py-2 text-sm">
            <p className="text-[var(--accent-crimson)]">Could not load overview statistics.</p>
            <Button size="sm" variant="secondary" onClick={() => void overviewQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Level</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-gold)]">
                {overview.character.level}
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Total XP</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--text-primary)]">
                {overview.character.totalXp}
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Current Streak</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-emerald)]">
                {overview.streak.currentStreak}d
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Best Streak</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-gold)]">
                {overview.streak.bestStreak}d
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Completions</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--text-primary)]">
                {overview.quests.totalCompleted}
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Today&apos;s Rate</p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-emerald)]">
                {overview.quests.todayDailyProgress.completionRate !== null
                  ? `${overview.quests.todayDailyProgress.completionRate}%`
                  : "—"}
              </p>
            </div>
          </div>
        )}
      </Panel>

      {/* Quest Analytics */}
      <Panel eyebrow="Quest Breakdown" title="Quest Analytics">
        {questsStatsQuery.isLoading ? (
          <p className="py-4 text-sm text-[var(--text-muted)]">Loading quest analytics…</p>
        ) : questsStatsQuery.isError ? (
          <div className="space-y-3 py-2 text-sm">
            <p className="text-[var(--accent-crimson)]">Could not load quest analytics.</p>
            <Button size="sm" variant="secondary" onClick={() => void questsStatsQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : !questStats ? null : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Completed in Period</p>
                <p className="tabular-nums mt-1 text-xl font-bold text-[var(--text-primary)]">
                  {questStats.totalCompleted}
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Daily Quests</p>
                <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-gold)]">
                  {questStats.byType.DAILY}
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Weekly Quests</p>
                <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-arcane)]">
                  {questStats.byType.WEEKLY}
                </p>
              </div>
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Main Quests</p>
                <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-emerald)]">
                  {questStats.byType.MAIN}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {QUEST_CATEGORIES.map((cat) => (
                <ProgressBar
                  key={cat}
                  label={QUEST_CATEGORY_LABELS[cat]}
                  value={questStats.byCategory[cat] ?? 0}
                  max={maxCategoryCount}
                  valueLabel={`${questStats.byCategory[cat] ?? 0}`}
                  tone="gold"
                />
              ))}
            </div>
          </div>
        )}
      </Panel>

      {/* Experience Analytics */}
      <ExperienceChart
        data={experienceQuery.data}
        weeklyXp={overview?.xp.thisWeek}
        totalXp={overview?.xp.total ?? overview?.character.totalXp}
        granularity={granularity}
        onGranularityChange={setGranularity}
        isLoading={experienceQuery.isLoading}
        isError={experienceQuery.isError}
        onRetry={() => void experienceQuery.refetch()}
      />

      {/* Activity Calendar */}
      <ActivityCalendar
        meta={monthMeta}
        todayLocalDateStr={todayStr}
        canGoNextMonth={canGoNextMonth}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        activity={activityQuery.data}
        isLoading={activityQuery.isLoading}
        isError={activityQuery.isError}
        onRetry={() => void activityQuery.refetch()}
      />
    </div>
  );
}
