import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { QuestDto } from "@habit-rpg/shared";
import { useAuth } from "../auth/AuthContext";
import { AchievementHighlights } from "../components/dashboard/AchievementHighlights";
import { CharacterFolio } from "../components/dashboard/CharacterFolio";
import { StreakCard } from "../components/dashboard/StreakCard";
import { TodaysQuestBoard } from "../components/dashboard/TodaysQuestBoard";
import { WeeklyProgress } from "../components/dashboard/WeeklyProgress";
import { Button } from "../components/ui/Button";
import { ApiClientError, api } from "../lib/api";
import { getUserLocalDateInfo } from "../lib/date";

function isScheduledForWeekday(quest: QuestDto, isoWeekday: number): boolean {
  const days = quest.schedule?.daysOfWeek;
  if (!Array.isArray(days) || days.length === 0) return true;
  return days.includes(isoWeekday);
}

export function DashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [completedTodayIds, setCompletedTodayIds] = useState<Set<string>>(() => new Set());
  const [feedback, setFeedback] = useState<string | null>(null);
  const [questError, setQuestError] = useState<string | null>(null);

  const dateInfo = useMemo(
    () => getUserLocalDateInfo(user?.timezone ?? "UTC"),
    [user?.timezone],
  );

  const characterQuery = useQuery({
    queryKey: ["character", "me"],
    queryFn: () => api.getCharacterMe(),
    enabled: Boolean(user),
  });

  const streakQuery = useQuery({
    queryKey: ["streaks", "me"],
    queryFn: () => api.getStreakMe(),
    enabled: Boolean(user),
  });

  const questsQuery = useQuery({
    queryKey: ["quests", "daily"],
    queryFn: () => api.getDailyQuests(),
    enabled: Boolean(user),
  });

  const achievementsQuery = useQuery({
    queryKey: ["achievements", "all"],
    queryFn: () => api.getAchievements(),
    enabled: Boolean(user),
  });

  const overviewQuery = useQuery({
    queryKey: ["statistics", "overview"],
    queryFn: () => api.getStatisticsOverview(),
    enabled: Boolean(user),
  });

  const weeklyQuestsQuery = useQuery({
    queryKey: ["statistics", "quests", dateInfo.mondayWeekStartStr, dateInfo.localDateStr],
    queryFn: () =>
      api.getStatisticsQuests(dateInfo.mondayWeekStartStr, dateInfo.localDateStr),
    enabled: Boolean(user),
  });

  const completeMutation = useMutation({
    mutationFn: (quest: QuestDto) => api.completeQuest(quest.id),
    onMutate: () => {
      setFeedback(null);
      setQuestError(null);
    },
    onSuccess: async (result, quest) => {
      setCompletedTodayIds((prev) => {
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
          `Unlocked ${result.unlockedAchievements.length} achievement${result.unlockedAchievements.length > 1 ? "s" : ""}!`,
        );
      }
      setFeedback(parts.join(" "));

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["character"] }),
        queryClient.invalidateQueries({ queryKey: ["streaks"] }),
        queryClient.invalidateQueries({ queryKey: ["quests"] }),
        queryClient.invalidateQueries({ queryKey: ["achievements"] }),
        queryClient.invalidateQueries({ queryKey: ["statistics"] }),
      ]);
    },
    onError: (err, quest) => {
      if (err instanceof ApiClientError && err.code === "QUEST_ALREADY_COMPLETED") {
        setCompletedTodayIds((prev) => {
          const next = new Set(prev);
          next.add(quest.id);
          return next;
        });
        setFeedback(`"${quest.title}" has already been completed today.`);
        return;
      }
      setQuestError(
        err instanceof Error ? err.message : "Could not complete quest. Please try again.",
      );
    },
  });

  const todaysQuests = useMemo(() => {
    const items = questsQuery.data?.items ?? [];
    return items.filter((q) => isScheduledForWeekday(q, dateInfo.isoWeekday));
  }, [questsQuery.data?.items, dateInfo.isoWeekday]);

  const handleRefreshAll = () => {
    void Promise.all([
      characterQuery.refetch(),
      streakQuery.refetch(),
      questsQuery.refetch(),
      achievementsQuery.refetch(),
      overviewQuery.refetch(),
      weeklyQuestsQuery.refetch(),
    ]);
  };

  if (!user) return null;

  const character = characterQuery.data ?? user.character;

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-xl border border-[var(--border-ornate)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
            {dateInfo.greeting} &middot; {dateInfo.formattedDate}
          </p>
          <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            Welcome, {user.displayName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Active adventurer:{" "}
            <span className="font-medium text-[var(--text-primary)]">
              {character?.characterName ?? "Adventurer"}
            </span>{" "}
            <span className="text-[var(--text-muted)]">({user.timezone})</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={handleRefreshAll}
            disabled={
              characterQuery.isFetching ||
              streakQuery.isFetching ||
              questsQuery.isFetching
            }
          >
            Refresh Ledger
          </Button>
          <Link
            to="/quests"
            className="inline-flex items-center rounded-md border border-[var(--accent-gold)] bg-[var(--accent-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-gold-ink)] hover:brightness-105"
          >
            Quest Journal
          </Link>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <CharacterFolio
            character={character ?? undefined}
            isLoading={characterQuery.isLoading && !character}
            isError={characterQuery.isError && !character}
            onRetry={() => void characterQuery.refetch()}
          />
        </div>
        <div>
          <StreakCard
            streak={streakQuery.data}
            isLoading={streakQuery.isLoading}
            isError={streakQuery.isError}
            onRetry={() => void streakQuery.refetch()}
          />
        </div>
      </div>

      <TodaysQuestBoard
        quests={todaysQuests}
        completedTodayIds={completedTodayIds}
        pendingQuestId={
          completeMutation.isPending ? completeMutation.variables?.id ?? null : null
        }
        feedback={feedback}
        errorMessage={questError}
        isLoading={questsQuery.isLoading}
        isError={questsQuery.isError}
        onComplete={(quest) => {
          if (completeMutation.isPending) return;
          completeMutation.mutate(quest);
        }}
        onRetry={() => void questsQuery.refetch()}
        onDismissFeedback={() => setFeedback(null)}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <WeeklyProgress
          overview={overviewQuery.data}
          weeklyQuests={weeklyQuestsQuery.data}
          isLoading={overviewQuery.isLoading || weeklyQuestsQuery.isLoading}
          isError={overviewQuery.isError || weeklyQuestsQuery.isError}
          onRetry={() => {
            void overviewQuery.refetch();
            void weeklyQuestsQuery.refetch();
          }}
        />
        <AchievementHighlights
          achievements={achievementsQuery.data?.items ?? []}
          isLoading={achievementsQuery.isLoading}
          isError={achievementsQuery.isError}
          onRetry={() => void achievementsQuery.refetch()}
        />
      </div>
    </div>
  );
}
