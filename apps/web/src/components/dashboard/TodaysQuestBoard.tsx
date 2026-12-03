import { Link } from "react-router-dom";
import { QUEST_CATEGORY_LABELS, type QuestDto } from "@habit-rpg/shared";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ScrollIcon, SparkIcon } from "../ui/Icons";
import { Panel } from "../ui/Panel";

export function TodaysQuestBoard({
  quests,
  completedTodayIds,
  pendingQuestId,
  feedback,
  errorMessage,
  isLoading,
  isError,
  onComplete,
  onRetry,
  onDismissFeedback,
}: {
  quests: QuestDto[];
  completedTodayIds: ReadonlySet<string>;
  pendingQuestId: string | null;
  feedback: string | null;
  errorMessage: string | null;
  isLoading: boolean;
  isError: boolean;
  onComplete: (quest: QuestDto) => void;
  onRetry: () => void;
  onDismissFeedback: () => void;
}) {
  return (
    <Panel
      eyebrow="Quest Board"
      title="Today's Daily Quests"
      headerRight={
        <Link
          to="/quests"
          className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
        >
          Manage Quests
        </Link>
      }
    >
      {feedback && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between gap-3 rounded-md border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-3.5 py-2.5 text-sm text-[var(--accent-emerald)]"
        >
          <span className="flex items-center gap-2">
            <SparkIcon className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={onDismissFeedback}
            className="text-xs underline-offset-2 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson-soft)] px-3.5 py-2.5 text-sm text-[var(--accent-crimson)]"
        >
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <p className="py-4 text-sm text-[var(--text-muted)]">Loading today&apos;s quests…</p>
      ) : isError ? (
        <div className="space-y-3 py-2 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load your Daily Quests.</p>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : quests.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-md border border-dashed border-[var(--border-subtle)] bg-[var(--bg-inset)] p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
            <ScrollIcon className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>No active Daily Quests scheduled for today</span>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Your daily ledger is empty. Visit the Quest Journal to adopt a built-in quest or craft your own habit quest.
          </p>
          <Link
            to="/quests"
            className="inline-flex items-center rounded-md border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-gold-ink)] hover:brightness-105"
          >
            Open Quest Journal
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {quests.map((q) => {
            const isCompletedToday = completedTodayIds.has(q.id);
            const isPending = pendingQuestId === q.id;
            return (
              <li
                key={q.id}
                className="flex flex-col gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <ScrollIcon className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {q.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">{QUEST_CATEGORY_LABELS[q.category]}</Badge>
                    <Badge tone="gold">
                      <span className="tabular-nums">+{q.xpReward} XP</span>
                    </Badge>
                    {isCompletedToday && <Badge tone="emerald">Completed Today</Badge>}
                  </div>
                </div>

                <Button
                  size="sm"
                  variant={isCompletedToday ? "secondary" : "primary"}
                  disabled={isCompletedToday || isPending}
                  onClick={() => onComplete(q)}
                  className="shrink-0"
                >
                  {isPending
                    ? "Completing…"
                    : isCompletedToday
                      ? "Completed"
                      : "Complete"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
