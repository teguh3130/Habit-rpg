import type { ExperienceGranularity, ExperienceStatisticsDto } from "@habit-rpg/shared";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";

export function ExperienceChart({
  data,
  weeklyXp,
  totalXp,
  granularity,
  onGranularityChange,
  isLoading,
  isError,
  onRetry,
}: {
  data?: ExperienceStatisticsDto;
  weeklyXp?: number;
  totalXp?: number;
  granularity: ExperienceGranularity;
  onGranularityChange: (g: ExperienceGranularity) => void;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const series = data?.series ?? [];
  const maxXp = Math.max(1, ...series.map((p) => p.xp));

  return (
    <Panel
      eyebrow="Experience Ledger"
      title="Experience Analytics"
      headerRight={
        <div
          className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5"
          role="group"
          aria-label="XP Chart Granularity"
        >
          {(["daily", "weekly"] as const).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={granularity === g}
              onClick={() => onGranularityChange(g)}
              className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                granularity === g
                  ? "bg-[var(--bg-surface)] text-[var(--accent-gold)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      }
    >
      {isLoading ? (
        <p className="py-6 text-sm text-[var(--text-muted)]">Charting experience chronicle…</p>
      ) : isError ? (
        <div className="space-y-3 py-2 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load experience analytics.</p>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                XP in Period
              </p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-gold)]">
                {data?.totalXpInRange ?? 0} XP
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                XP This Week
              </p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--accent-emerald)]">
                {weeklyXp ?? 0} XP
              </p>
            </div>
            <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Lifetime Total XP
              </p>
              <p className="tabular-nums mt-1 text-xl font-bold text-[var(--text-primary)]">
                {totalXp ?? 0} XP
              </p>
            </div>
          </div>

          {series.length === 0 || (data?.totalXpInRange ?? 0) === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--border-subtle)] bg-[var(--bg-inset)] p-5 text-center text-xs text-[var(--text-muted)]">
              No XP earned during this date range yet.
            </div>
          ) : (
            <div className="space-y-2">
              <div
                className="flex h-40 items-end gap-1 overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 pt-4 pb-2"
                role="img"
                aria-label={`Experience earned (${granularity}) from ${data?.from} to ${data?.to}`}
              >
                {series.map((point) => {
                  const pct = point.xp > 0 ? Math.max(8, Math.round((point.xp / maxXp) * 100)) : 2;
                  return (
                    <div
                      key={point.periodStart}
                      title={`${point.periodStart}: ${point.xp} XP`}
                      className="group flex h-full min-w-[10px] flex-1 flex-col items-center justify-end gap-1"
                    >
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t transition-colors ${
                          point.xp > 0
                            ? "bg-[var(--accent-gold)] group-hover:brightness-110"
                            : "bg-[var(--border-subtle)]/50"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>{series[0]?.periodStart}</span>
                <span>Peak: {maxXp} XP</span>
                <span>{series[series.length - 1]?.periodStart}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
