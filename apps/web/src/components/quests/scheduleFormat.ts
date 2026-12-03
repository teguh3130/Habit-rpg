import type { QuestType } from "@habit-rpg/shared";

export const ISO_WEEKDAYS = [
  { value: 1, short: "Mon", full: "Monday" },
  { value: 2, short: "Tue", full: "Tuesday" },
  { value: 3, short: "Wed", full: "Wednesday" },
  { value: 4, short: "Thu", full: "Thursday" },
  { value: 5, short: "Fri", full: "Friday" },
  { value: 6, short: "Sat", full: "Saturday" },
  { value: 7, short: "Sun", full: "Sunday" },
] as const;

const DAY_LABEL_BY_NUM = new Map<number, string>(
  ISO_WEEKDAYS.map((d) => [d.value, d.short]),
);

const FULL_DAY_BY_NUM = new Map<number, string>(
  ISO_WEEKDAYS.map((d) => [d.value, d.full]),
);

/** Formats a quest's schedule JSON into a concise readable label. */
export function formatQuestSchedule(
  questType: QuestType,
  schedule: Record<string, unknown> | null,
): string {
  if (questType === "DAILY") {
    const days = schedule?.daysOfWeek;
    if (!Array.isArray(days) || days.length === 0 || days.length === 7) {
      return "Every day";
    }
    const sorted = [...days].filter((d): d is number => typeof d === "number").sort((a, b) => a - b);
    return sorted.map((d) => DAY_LABEL_BY_NUM.get(d) ?? String(d)).join(", ");
  }

  if (questType === "WEEKLY") {
    const start = typeof schedule?.weekStartsOn === "number" ? schedule.weekStartsOn : 1;
    return `Week starts ${FULL_DAY_BY_NUM.get(start) ?? "Monday"}`;
  }

  const dueDate = typeof schedule?.dueDate === "string" ? schedule.dueDate : null;
  return dueDate ? `Due ${dueDate}` : "No due date";
}

export function periodLabelForType(questType: QuestType): string {
  if (questType === "DAILY") return "today";
  if (questType === "WEEKLY") return "this week";
  return "campaign";
}
