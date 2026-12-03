import { useState } from "react";
import { QUEST_CATEGORY_LABELS, type QuestDto, type QuestType } from "@habit-rpg/shared";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ScrollIcon, SparkIcon } from "../ui/Icons";
import { formatQuestSchedule, periodLabelForType } from "./scheduleFormat";

const TYPE_LABELS: Record<QuestType, string> = {
  DAILY: "Daily",
  WEEKLY: "Weekly",
  MAIN: "Main",
};

const TYPE_TONES: Record<QuestType, "gold" | "arcane" | "emerald"> = {
  DAILY: "gold",
  WEEKLY: "arcane",
  MAIN: "emerald",
};

export function QuestJournalCard({
  quest,
  isCompletedInPeriod,
  isCompleting,
  isArchiving,
  onComplete,
  onEdit,
  onArchive,
}: {
  quest: QuestDto;
  isCompletedInPeriod: boolean;
  isCompleting: boolean;
  isArchiving: boolean;
  onComplete: (quest: QuestDto) => void;
  onEdit: (quest: QuestDto) => void;
  onArchive: (quest: QuestDto) => void;
}) {
  const [confirmingArchive, setConfirmingArchive] = useState(false);
  const isArchived = Boolean(quest.archivedAt);
  const canComplete = !isArchived && quest.isActive && !isCompletedInPeriod;

  return (
    <article className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--border-ornate)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TYPE_TONES[quest.questType]}>
              {TYPE_LABELS[quest.questType]}
            </Badge>
            <Badge tone="neutral">{QUEST_CATEGORY_LABELS[quest.category]}</Badge>
            <Badge tone="gold">
              <SparkIcon className="h-3 w-3" />+{quest.xpReward} XP
            </Badge>
            {quest.isBuiltIn && <Badge tone="neutral">Guild Template</Badge>}
            {isArchived ? (
              <Badge tone="neutral">Archived</Badge>
            ) : !quest.isActive ? (
              <Badge tone="neutral">Inactive</Badge>
            ) : isCompletedInPeriod ? (
              <Badge tone="emerald">
                <SparkIcon className="h-3 w-3" />
                Completed {periodLabelForType(quest.questType)}
              </Badge>
            ) : null}
          </div>

          <div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              {quest.title}
            </h3>
            {quest.description && (
              <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                {quest.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <ScrollIcon className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
              {formatQuestSchedule(quest.questType, quest.schedule)}
            </span>
            <span className="tabular-nums">
              {quest.completionCount} total completion{quest.completionCount === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {!isArchived && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={isCompletedInPeriod ? "secondary" : "primary"}
              disabled={!canComplete || isCompleting || isArchiving}
              onClick={() => onComplete(quest)}
            >
              {isCompleting
                ? "Completing…"
                : isCompletedInPeriod
                  ? "Completed"
                  : "Complete"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={isCompleting || isArchiving}
              onClick={() => onEdit(quest)}
            >
              Edit
            </Button>
            {!confirmingArchive && (
              <Button
                size="sm"
                variant="danger"
                disabled={isCompleting || isArchiving}
                onClick={() => setConfirmingArchive(true)}
              >
                Archive
              </Button>
            )}
          </div>
        )}
      </div>

      {confirmingArchive && !isArchived && (
        <div
          role="region"
          aria-label={`Confirm archive ${quest.title}`}
          className="mt-3 flex flex-col gap-2 rounded-md border border-[var(--accent-crimson)]/40 bg-[var(--accent-crimson-soft)] p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-[var(--text-primary)]">
            Archive <strong>{quest.title}</strong>? Completion history will be preserved, and
            archived quests cannot be completed or edited.
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={isArchiving}
              onClick={() => setConfirmingArchive(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={isArchiving}
              onClick={() => onArchive(quest)}
            >
              {isArchiving ? "Archiving…" : "Confirm Archive"}
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
