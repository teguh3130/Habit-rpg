import type { AchievementDto } from "@habit-rpg/shared";
import { Link } from "react-router-dom";
import { Badge } from "../ui/Badge";
import { Panel } from "../ui/Panel";
import { ProgressBar } from "../ui/ProgressBar";

export function AchievementHighlights({
  achievements,
  isLoading,
  isError,
  onRetry,
}: {
  achievements?: AchievementDto[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const unlocked = (achievements ?? []).filter((a) => a.unlocked);
  const locked = (achievements ?? []).filter((a) => !a.unlocked);

  return (
    <Panel
      eyebrow="Hall of Honors"
      title="Achievements"
      headerRight={
        <Link
          to="/achievements"
          className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
        >
          View All
        </Link>
      }
    >
      {isLoading ? (
        <p className="py-2 text-sm text-[var(--text-muted)]">Loading honors…</p>
      ) : isError || !achievements ? (
        <div className="space-y-3 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load achievements.</p>
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Badge tone="gold">
              <span className="tabular-nums">
                {unlocked.length} / {achievements.length} Unlocked
              </span>
            </Badge>
          </div>

          {unlocked.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Complete your first quest to unlock <strong className="text-[var(--text-primary)]">First Step</strong>.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Unlocked
              </p>
              <ul className="space-y-2">
                {unlocked.slice(0, 3).map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{a.name}</p>
                      <p className="text-[var(--text-muted)]">{a.description}</p>
                    </div>
                    <Badge tone="emerald">Unlocked</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {locked.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                In Progress
              </p>
              <div className="space-y-3">
                {locked.slice(0, 2).map((a) => (
                  <ProgressBar
                    key={a.id}
                    label={`${a.name} — ${a.description}`}
                    value={a.progress.current}
                    max={a.progress.target}
                    tone="arcane"
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
