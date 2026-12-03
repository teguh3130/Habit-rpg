import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateCustomQuestInput,
  QuestDto,
  QuestStatusFilter,
  QuestType,
  UpdateQuestInput,
} from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { QuestFormPanel } from "../components/quests/QuestFormPanel";
import { QuestJournalCard } from "../components/quests/QuestJournalCard";
import { Button } from "../components/ui/Button";
import { ScrollIcon, SparkIcon } from "../components/ui/Icons";
import { ApiClientError, api } from "../lib/api";

const TYPE_FILTERS: Array<{ value: "ALL" | QuestType; label: string }> = [
  { value: "ALL", label: "All Quests" },
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MAIN", label: "Main" },
];

const STATUS_FILTERS: Array<{ value: QuestStatusFilter; label: string }> = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
];

export function QuestJournalPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [questTypeFilter, setQuestTypeFilter] = useState<"ALL" | QuestType>("ALL");
  const [statusFilter, setStatusFilter] = useState<QuestStatusFilter>("active");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<
    | { mode: "closed" }
    | { mode: "create" }
    | { mode: "edit"; quest: QuestDto }
  >({ mode: "closed" });
  const [formServerError, setFormServerError] = useState<string | null>(null);

  const [completedInPeriodIds, setCompletedInPeriodIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const trimmedSearch = searchQuery.trim();
  const questsQuery = useQuery({
    queryKey: [
      "quests",
      "journal",
      statusFilter,
      questTypeFilter,
      trimmedSearch,
      page,
    ],
    queryFn: () =>
      api.getQuests({
        status: statusFilter,
        questType: questTypeFilter === "ALL" ? undefined : questTypeFilter,
        q: trimmedSearch || undefined,
        page,
        pageSize: 10,
      }),
    enabled: Boolean(user),
  });

  const invalidateJournalAndStats = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["quests"] }),
      queryClient.invalidateQueries({ queryKey: ["statistics"] }),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: (input: CreateCustomQuestInput) => api.createQuest(input),
    onMutate: () => {
      setFormServerError(null);
      setBannerSuccess(null);
      setBannerError(null);
    },
    onSuccess: async (created) => {
      setFormState({ mode: "closed" });
      setStatusFilter("active");
      setPage(1);
      setBannerSuccess(`Recorded new quest "${created.title}" (+${created.xpReward} XP).`);
      await invalidateJournalAndStats();
    },
    onError: (err) => {
      setFormServerError(
        err instanceof Error ? err.message : "Could not create quest.",
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ questId, input }: { questId: string; input: UpdateQuestInput }) =>
      api.updateQuest(questId, input),
    onMutate: () => {
      setFormServerError(null);
      setBannerSuccess(null);
      setBannerError(null);
    },
    onSuccess: async (updated) => {
      setFormState({ mode: "closed" });
      setBannerSuccess(`Updated quest "${updated.title}".`);
      await invalidateJournalAndStats();
    },
    onError: (err) => {
      setFormServerError(
        err instanceof Error ? err.message : "Could not update quest.",
      );
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (quest: QuestDto) => api.archiveQuest(quest.id),
    onMutate: () => {
      setBannerSuccess(null);
      setBannerError(null);
    },
    onSuccess: async (archived) => {
      setBannerSuccess(
        `Archived "${archived.title}". Its completion history remains in your chronicle.`,
      );
      await invalidateJournalAndStats();
    },
    onError: (err) => {
      setBannerError(
        err instanceof Error ? err.message : "Could not archive quest.",
      );
    },
  });

  const completeMutation = useMutation({
    mutationFn: (quest: QuestDto) => api.completeQuest(quest.id),
    onMutate: () => {
      setBannerSuccess(null);
      setBannerError(null);
    },
    onSuccess: async (result, quest) => {
      setCompletedInPeriodIds((prev) => {
        const next = new Set(prev);
        next.add(quest.id);
        return next;
      });
      const parts = [`Completed "${quest.title}" for +${result.xp.awarded} XP.`];
      if (result.xp.leveledUp) {
        parts.push(`Level Up! Reached Level ${result.xp.level}.`);
      }
      if (result.unlockedAchievements && result.unlockedAchievements.length > 0) {
        parts.push(
          `Unlocked ${result.unlockedAchievements.length} achievement${
            result.unlockedAchievements.length > 1 ? "s" : ""
          }!`,
        );
      }
      setBannerSuccess(parts.join(" "));

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["quests"] }),
        queryClient.invalidateQueries({ queryKey: ["character"] }),
        queryClient.invalidateQueries({ queryKey: ["streaks"] }),
        queryClient.invalidateQueries({ queryKey: ["achievements"] }),
        queryClient.invalidateQueries({ queryKey: ["statistics"] }),
      ]);
    },
    onError: (err, quest) => {
      if (err instanceof ApiClientError && err.code === "QUEST_ALREADY_COMPLETED") {
        setCompletedInPeriodIds((prev) => {
          const next = new Set(prev);
          next.add(quest.id);
          return next;
        });
        setBannerSuccess(`"${quest.title}" has already been completed for this period.`);
        return;
      }
      setBannerError(
        err instanceof Error ? err.message : "Could not complete quest.",
      );
    },
  });

  if (!user) return null;

  const data = questsQuery.data;
  const items = data?.items ?? [];

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-ornate)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
            Adventurer&apos;s Ledger
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            Quest Journal
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage your Daily habits, Weekly goals, and Main quests.
          </p>
        </div>
        <Button
          onClick={() => {
            setFormServerError(null);
            setFormState({ mode: "create" });
          }}
        >
          + New Quest
        </Button>
      </section>

      {formState.mode !== "closed" && (
        <QuestFormPanel
          key={formState.mode === "edit" ? formState.quest.id : "create"}
          mode={formState.mode}
          initialQuest={formState.mode === "edit" ? formState.quest : undefined}
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          serverError={formServerError}
          onCancel={() => {
            setFormServerError(null);
            setFormState({ mode: "closed" });
          }}
          onCreate={(input) => {
            if (createMutation.isPending) return;
            createMutation.mutate(input);
          }}
          onUpdate={(questId, input) => {
            if (updateMutation.isPending) return;
            updateMutation.mutate({ questId, input });
          }}
        />
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-4 py-3 text-sm text-[var(--accent-emerald)]"
        >
          <span className="flex items-center gap-2">
            <SparkIcon className="h-4 w-4 shrink-0" />
            <span>{bannerSuccess}</span>
          </span>
          <button
            type="button"
            onClick={() => setBannerSuccess(null)}
            className="cursor-pointer text-xs underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {bannerError && (
        <div
          role="alert"
          className="rounded-md border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson-soft)] px-4 py-3 text-sm text-[var(--accent-crimson)]"
        >
          {bannerError}
        </div>
      )}

      <section
        aria-label="Quest Filters"
        className="flex flex-col gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quest Type Filter">
          {TYPE_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={questTypeFilter === f.value}
              onClick={() => {
                setQuestTypeFilter(f.value);
                setPage(1);
              }}
              className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                questTypeFilter === f.value
                  ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-0.5" role="group" aria-label="Quest Status Filter">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s.value}
                type="button"
                aria-pressed={statusFilter === s.value}
                onClick={() => {
                  setStatusFilter(s.value);
                  setPage(1);
                }}
                className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  statusFilter === s.value
                    ? "bg-[var(--bg-surface)] text-[var(--accent-gold)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            aria-label="Search quests"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search quests…"
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </section>

      {questsQuery.isLoading ? (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
          Opening your Quest Journal…
        </div>
      ) : questsQuery.isError ? (
        <div className="space-y-3 rounded-lg border border-[var(--accent-crimson)]/40 bg-[var(--bg-elevated)] p-6 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load your Quest Journal.</p>
          <Button size="sm" variant="secondary" onClick={() => void questsQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <ScrollIcon className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>
              {statusFilter === "archived"
                ? "No archived quests found"
                : "No quests match your current filter"}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {statusFilter === "archived"
              ? "Quests you archive will appear here with their completion history intact."
              : "Draft a new custom quest to begin tracking your adventure."}
          </p>
          {statusFilter === "active" && (
            <Button
              size="sm"
              onClick={() => {
                setFormServerError(null);
                setFormState({ mode: "create" });
              }}
            >
              Create First Quest
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((quest) => (
            <QuestJournalCard
              key={quest.id}
              quest={quest}
              isCompletedInPeriod={completedInPeriodIds.has(quest.id)}
              isCompleting={
                completeMutation.isPending && completeMutation.variables?.id === quest.id
              }
              isArchiving={
                archiveMutation.isPending && archiveMutation.variables?.id === quest.id
              }
              onComplete={(q) => {
                if (completeMutation.isPending) return;
                completeMutation.mutate(q);
              }}
              onEdit={(q) => {
                setFormServerError(null);
                setFormState({ mode: "edit", quest: q });
              }}
              onArchive={(q) => {
                if (archiveMutation.isPending) return;
                archiveMutation.mutate(q);
              }}
            />
          ))}

          {data && data.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-secondary)]">
              <span>
                Page {data.page} of {data.totalPages} ({data.total} quests)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= data.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
