import { useState, type FormEvent } from "react";
import {
  QUEST_CATEGORIES,
  QUEST_CATEGORY_LABELS,
  QUEST_DESCRIPTION_MAX,
  QUEST_TITLE_MAX,
  QUEST_TYPES,
  QUEST_XP_MAX,
  QUEST_XP_MIN,
  createCustomQuestSchema,
  updateQuestSchema,
  type CreateCustomQuestInput,
  type QuestCategory,
  type QuestDto,
  type QuestType,
  type UpdateQuestInput,
} from "@habit-rpg/shared";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Panel } from "../ui/Panel";
import { ISO_WEEKDAYS } from "./scheduleFormat";

const TYPE_LABELS: Record<QuestType, string> = {
  DAILY: "Daily",
  WEEKLY: "Weekly",
  MAIN: "Main",
};

interface QuestFormPanelProps {
  mode: "create" | "edit";
  initialQuest?: QuestDto;
  isSubmitting: boolean;
  serverError: string | null;
  onCancel: () => void;
  onCreate: (input: CreateCustomQuestInput) => void;
  onUpdate: (questId: string, input: UpdateQuestInput) => void;
}

export function QuestFormPanel({
  mode,
  initialQuest,
  isSubmitting,
  serverError,
  onCancel,
  onCreate,
  onUpdate,
}: QuestFormPanelProps) {
  const hasHistory = mode === "edit" && (initialQuest?.completionCount ?? 0) > 0;

  const [title, setTitle] = useState(initialQuest?.title ?? "");
  const [description, setDescription] = useState(initialQuest?.description ?? "");
  const [questType, setQuestType] = useState<QuestType>(initialQuest?.questType ?? "DAILY");
  const [category, setCategory] = useState<QuestCategory>(
    initialQuest?.category ?? "PRODUCTIVITY",
  );
  const [xpReward, setXpReward] = useState<string>(
    String(initialQuest?.xpReward ?? 25),
  );

  // Schedule state
  const initialDays = Array.isArray(initialQuest?.schedule?.daysOfWeek)
    ? (initialQuest.schedule.daysOfWeek as number[])
    : [];
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(initialDays);
  const [weekStartsOn, setWeekStartsOn] = useState<number>(
    typeof initialQuest?.schedule?.weekStartsOn === "number"
      ? initialQuest.schedule.weekStartsOn
      : 1,
  );
  const [dueDate, setDueDate] = useState<string>(
    typeof initialQuest?.schedule?.dueDate === "string"
      ? initialQuest.schedule.dueDate
      : "",
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const buildSchedule = (): Record<string, unknown> | undefined => {
    if (questType === "DAILY") {
      return daysOfWeek.length > 0 ? { daysOfWeek } : undefined;
    }
    if (questType === "WEEKLY") {
      return { weekStartsOn };
    }
    return dueDate.trim() ? { dueDate: dueDate.trim() } : undefined;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const parsedXp = Number(xpReward);
    const errors: Record<string, string> = {};

    if (!trimmedTitle) {
      errors.title = "Quest title is required.";
    } else if (trimmedTitle.length > QUEST_TITLE_MAX) {
      errors.title = `Title must be at most ${QUEST_TITLE_MAX} characters.`;
    }

    if (trimmedDesc.length > QUEST_DESCRIPTION_MAX) {
      errors.description = `Description must be at most ${QUEST_DESCRIPTION_MAX} characters.`;
    }

    if (!Number.isInteger(parsedXp) || parsedXp < QUEST_XP_MIN || parsedXp > QUEST_XP_MAX) {
      errors.xpReward = `XP reward must be an integer between ${QUEST_XP_MIN} and ${QUEST_XP_MAX}.`;
    }

    if (questType === "MAIN" && dueDate.trim()) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim())) {
        errors.schedule = "Due date must use YYYY-MM-DD format.";
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const schedule = buildSchedule();

    if (mode === "create") {
      const candidate: CreateCustomQuestInput = {
        title: trimmedTitle,
        description: trimmedDesc,
        category,
        xpReward: parsedXp,
        questType,
        ...(schedule ? { schedule } : {}),
      };
      const check = createCustomQuestSchema.safeParse(candidate);
      if (!check.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of check.error.issues) {
          const key = String(issue.path[0] ?? "form");
          nextErrors[key] = issue.message;
        }
        setFieldErrors(nextErrors);
        return;
      }
      setFieldErrors({});
      onCreate(check.data);
      return;
    }

    if (!initialQuest) return;
    const updateCandidate: UpdateQuestInput = {
      title: trimmedTitle,
      description: trimmedDesc,
      xpReward: parsedXp,
      ...(hasHistory ? {} : { category, questType }),
      schedule: schedule ?? null,
    };
    const check = updateQuestSchema.safeParse(updateCandidate);
    if (!check.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of check.error.issues) {
        const key = String(issue.path[0] ?? "form");
        nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});
    onUpdate(initialQuest.id, check.data);
  };

  return (
    <Panel
      eyebrow={mode === "create" ? "New Commission" : "Amend Commission"}
      title={mode === "create" ? "Draft a Custom Quest" : `Edit "${initialQuest?.title}"`}
      headerRight={
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {mode === "edit" && initialQuest?.isBuiltIn && (
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            Adopted from a Guild template. Changes apply only to your personal quest entry.
          </div>
        )}

        {hasHistory && (
          <div className="rounded-md border border-[var(--accent-gold)]/40 bg-[var(--accent-gold-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-gold)]">
            This quest already has {initialQuest?.completionCount} recorded completion
            {initialQuest?.completionCount === 1 ? "" : "s"}. Quest type and category are locked to
            preserve your chronicle history.
          </div>
        )}

        {serverError && (
          <div
            role="alert"
            className="rounded-md border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson-soft)] px-3.5 py-2.5 text-sm text-[var(--accent-crimson)]"
          >
            {serverError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Quest Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Read 20 pages of fantasy lore"
              maxLength={QUEST_TITLE_MAX + 10}
              required
              error={fieldErrors.title}
            />
          </div>
          <div>
            <Input
              label={`XP Reward (${QUEST_XP_MIN}–${QUEST_XP_MAX})`}
              type="number"
              min={QUEST_XP_MIN}
              max={QUEST_XP_MAX}
              value={xpReward}
              onChange={(e) => setXpReward(e.target.value)}
              required
              error={fieldErrors.xpReward}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="quest-description"
            className="text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]"
          >
            Description (optional)
          </label>
          <textarea
            id="quest-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what completing this quest means…"
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-ornate)]"
          />
          {fieldErrors.description && (
            <p className="text-xs text-[var(--accent-crimson)]">{fieldErrors.description}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="quest-type"
              className="text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Quest Type {hasHistory ? "(Locked)" : ""}
            </label>
            <select
              id="quest-type"
              value={questType}
              disabled={hasHistory}
              onChange={(e) => setQuestType(e.target.value as QuestType)}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)] disabled:opacity-60"
            >
              {QUEST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="quest-category"
              className="text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Category {hasHistory ? "(Locked)" : ""}
            </label>
            <select
              id="quest-category"
              value={category}
              disabled={hasHistory}
              onChange={(e) => setCategory(e.target.value as QuestCategory)}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)] disabled:opacity-60"
            >
              {QUEST_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {QUEST_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {questType === "DAILY" && (
          <fieldset className="space-y-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3.5">
            <legend className="px-1 text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]">
              Daily Schedule (leave all unchecked for every day)
            </legend>
            <div className="flex flex-wrap gap-2">
              {ISO_WEEKDAYS.map((d) => {
                const checked = daysOfWeek.includes(d.value);
                return (
                  <label
                    key={d.value}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors ${
                      checked
                        ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDay(d.value)}
                      className="sr-only"
                    />
                    <span>{d.short}</span>
                  </label>
                );
              })}
            </div>
            {fieldErrors.schedule && (
              <p className="text-xs text-[var(--accent-crimson)]">{fieldErrors.schedule}</p>
            )}
          </fieldset>
        )}

        {questType === "WEEKLY" && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="weekly-starts-on"
              className="text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Week Starts On
            </label>
            <select
              id="weekly-starts-on"
              value={weekStartsOn}
              onChange={(e) => setWeekStartsOn(Number(e.target.value))}
              className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-2 text-sm text-[var(--text-primary)] sm:max-w-xs"
            >
              {ISO_WEEKDAYS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.full}
                </option>
              ))}
            </select>
          </div>
        )}

        {questType === "MAIN" && (
          <div className="sm:max-w-xs">
            <Input
              label="Target Due Date (optional)"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              error={fieldErrors.schedule}
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? mode === "create"
                ? "Recording Quest…"
                : "Saving Changes…"
              : mode === "create"
                ? "Create Quest"
                : "Save Changes"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
