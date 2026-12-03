import type { StreakSummaryDto } from "@habit-rpg/shared";
import { Badge } from "../ui/Badge";
import { FlameIcon } from "../ui/Icons";
import { Panel } from "../ui/Panel";
import { ProgressBar } from "../ui/ProgressBar";

export function StreakCard({
  streak,
  isLoading,
  isError,
  onRetry,
}: {
  streak?: StreakSummaryDto;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  return (
    <Panel
      eyebrow="Daily Discipline"
      title="Adventurer Streak"
      headerRight={
        streak ? (
          <Badge tone={streak.today.isQualified ? "emerald" : "neutral"}>
            <FlameIcon className="h-3.5 w-3.5" />
            {streak.today.isQualified ? "Qualified Today" : "In Progress"}
          </Badge>
        ) : null
      }
    >
      {isLoading ? (
        <p className="py-2 text-sm text-[var(--text-muted)]">Checking streak records…</p>
      ) : isError || !streak ? (
        <div className="space-y-3 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load streak status.</p>
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Current Streak
              </p>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--accent-emerald)]">
                {streak.currentStreak}{" "}
                <span className="text-xs font-normal text-[var(--text-secondary)]">
                  {streak.currentStreak === 1 ? "day" : "days"}
                </span>
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Best Streak
              </p>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--accent-gold)]">
                {streak.bestStreak}{" "}
                <span className="text-xs font-normal text-[var(--text-secondary)]">
                  {streak.bestStreak === 1 ? "day" : "days"}
                </span>
              </p>
            </div>
          </div>

          <ProgressBar
            label="Today's Daily Target"
            value={streak.today.completedDailyQuests}
            max={streak.today.requiredDailyQuests}
            valueLabel={`${streak.today.completedDailyQuests} / ${streak.today.requiredDailyQuests} Daily Quests`}
            tone="gold"
          />
        </div>
      )}
    </Panel>
  );
}
