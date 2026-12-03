import type { OverviewStatisticsDto, QuestStatisticsDto } from "@habit-rpg/shared";
import { Link } from "react-router-dom";
import { Panel } from "../ui/Panel";

export function WeeklyProgress({
  overview,
  weeklyQuests,
  isLoading,
  isError,
  onRetry,
}: {
  overview?: OverviewStatisticsDto;
  weeklyQuests?: QuestStatisticsDto;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const rate = overview?.quests.todayDailyProgress.completionRate ?? null;

  return (
    <Panel
      eyebrow="Guild Chronicle"
      title="Weekly Progress"
      headerRight={
        <Link
          to="/statistics"
          className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
        >
          Full Statistics
        </Link>
      }
    >
      {isLoading ? (
        <p className="py-2 text-sm text-[var(--text-muted)]">Calculating weekly chronicle…</p>
      ) : isError || !overview ? (
        <div className="space-y-3 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load weekly statistics.</p>
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Quests This Week
            </p>
            <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--text-primary)]">
              {weeklyQuests ? weeklyQuests.totalCompleted : overview.quests.totalCompleted}
            </p>
          </div>
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Weekly XP Earned
            </p>
            <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--accent-gold)]">
              {overview.xp.thisWeek}
            </p>
          </div>
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Today&apos;s Daily Rate
            </p>
            <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--accent-emerald)]">
              {rate !== null ? `${rate}%` : "—"}
            </p>
            {rate === null && (
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">No scheduled dailies</p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
