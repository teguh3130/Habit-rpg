import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { AchievementDto } from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ScrollIcon, SparkIcon } from "../components/ui/Icons";
import { Panel } from "../components/ui/Panel";
import { ProgressBar } from "../components/ui/ProgressBar";
import { api } from "../lib/api";

type AchievementFilter = "ALL" | "UNLOCKED" | "IN_PROGRESS" | "LOCKED";

function formatUnlockedDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

function AchievementCard({ item }: { item: AchievementDto }) {
  const unlockedDate = formatUnlockedDate(item.unlockedAt);
  const inProgress = !item.unlocked && item.progress.current > 0;

  return (
    <article
      className={`flex flex-col justify-between gap-3 rounded-lg border p-4 ${
        item.unlocked
          ? "border-[var(--accent-gold)]/60 bg-[var(--bg-surface)]"
          : "border-[var(--border-subtle)] bg-[var(--bg-inset)]"
      }`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded border ${
                item.unlocked
                  ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
              }`}
            >
              <SparkIcon className="h-3.5 w-3.5" />
            </span>
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              {item.name}
            </h3>
          </div>

          {item.unlocked ? (
            <Badge tone="emerald">Unlocked</Badge>
          ) : inProgress ? (
            <Badge tone="arcane">In Progress</Badge>
          ) : (
            <Badge tone="neutral">Locked</Badge>
          )}
        </div>

        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {item.description}
        </p>
      </div>

      <div className="space-y-2 pt-1">
        <ProgressBar
          label="Progress"
          value={item.progress.current}
          max={item.progress.target}
          tone={item.unlocked ? "emerald" : inProgress ? "arcane" : "gold"}
        />
        {unlockedDate && (
          <p className="text-[11px] text-[var(--text-muted)]">
            Earned on {unlockedDate}
          </p>
        )}
      </div>
    </article>
  );
}

export function AchievementHallPage() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<AchievementFilter>("ALL");

  const allQuery = useQuery({
    queryKey: ["achievements", "all"],
    queryFn: () => api.getAchievements(),
    enabled: Boolean(user),
  });

  const myQuery = useQuery({
    queryKey: ["achievements", "me"],
    queryFn: () => api.getMyAchievements(),
    enabled: Boolean(user),
  });

  const merged = useMemo(() => {
    const all = allQuery.data?.items ?? [];
    const mine = myQuery.data?.items ?? [];
    const myById = new Map(mine.map((m) => [m.id, m]));
    return all.map((item) => myById.get(item.id) ?? item);
  }, [allQuery.data?.items, myQuery.data?.items]);

  const unlocked = useMemo(
    () => merged.filter((a) => a.unlocked),
    [merged],
  );
  const inProgress = useMemo(
    () => merged.filter((a) => !a.unlocked && a.progress.current > 0),
    [merged],
  );
  const locked = useMemo(
    () => merged.filter((a) => !a.unlocked && a.progress.current === 0),
    [merged],
  );

  if (!user) return null;

  const isLoading = allQuery.isLoading || myQuery.isLoading;
  const isError = allQuery.isError || myQuery.isError;

  const showUnlocked = filter === "ALL" || filter === "UNLOCKED";
  const showInProgress = filter === "ALL" || filter === "IN_PROGRESS";
  const showLocked = filter === "ALL" || filter === "LOCKED";

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-ornate)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
            Hall of Honors
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            Achievement Hall
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Chronicle of guild milestones earned across your adventures.
          </p>
        </div>
        {!isLoading && !isError && (
          <Badge tone="gold">
            <span className="tabular-nums">
              {unlocked.length} / {merged.length} Unlocked
            </span>
          </Badge>
        )}
      </section>

      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Achievement Filter"
      >
        {(
          [
            { value: "ALL", label: `All (${merged.length})` },
            { value: "UNLOCKED", label: `Unlocked (${unlocked.length})` },
            { value: "IN_PROGRESS", label: `In Progress (${inProgress.length})` },
            { value: "LOCKED", label: `Locked (${locked.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.value}
            type="button"
            aria-pressed={filter === tab.value}
            onClick={() => setFilter(tab.value)}
            className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === tab.value
                ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
          Consulting the Hall of Honors…
        </div>
      ) : isError ? (
        <div className="space-y-3 rounded-lg border border-[var(--accent-crimson)]/40 bg-[var(--bg-elevated)] p-6 text-sm">
          <p className="text-[var(--accent-crimson)]">
            Could not load achievements.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void allQuery.refetch();
              void myQuery.refetch();
            }}
          >
            Retry
          </Button>
        </div>
      ) : merged.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <ScrollIcon className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>No achievements available yet</span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Complete quests and build your daily streak to earn guild honors.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {showUnlocked && (
            <Panel
              eyebrow="Earned Honors"
              title="Unlocked"
              headerRight={
                <Badge tone="emerald">
                  <span className="tabular-nums">{unlocked.length}</span>
                </Badge>
              }
            >
              {unlocked.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No achievements unlocked yet. Complete a quest to earn your first honor!
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {unlocked.map((a) => (
                    <AchievementCard key={a.id} item={a} />
                  ))}
                </div>
              )}
            </Panel>
          )}

          {showInProgress && (
            <Panel
              eyebrow="Active Pursuits"
              title="In Progress"
              headerRight={
                <Badge tone="arcane">
                  <span className="tabular-nums">{inProgress.length}</span>
                </Badge>
              }
            >
              {inProgress.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No achievements currently in progress.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {inProgress.map((a) => (
                    <AchievementCard key={a.id} item={a} />
                  ))}
                </div>
              )}
            </Panel>
          )}

          {showLocked && (
            <Panel
              eyebrow="Undiscovered Milestones"
              title="Locked"
              headerRight={
                <Badge tone="neutral">
                  <span className="tabular-nums">{locked.length}</span>
                </Badge>
              }
            >
              {locked.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No locked achievements remaining in this section.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {locked.map((a) => (
                    <AchievementCard key={a.id} item={a} />
                  ))}
                </div>
              )}
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
