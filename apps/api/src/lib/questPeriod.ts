import type { QuestType } from "@habit-rpg/shared";
import { conflict } from "./errors.js";

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export interface LocalCalendarDate {
  year: number;
  month: number;
  day: number;
  /** ISO weekday: 1 = Monday ... 7 = Sunday. */
  isoWeekday: number;
  /** YYYY-MM-DD in the user's IANA timezone. */
  localDateStr: string;
  /** Midnight UTC Date object for Prisma `@db.Date` columns. */
  localDate: Date;
}

export interface QuestPeriod {
  periodKey: string;
  localDateStr: string;
  localDate: Date;
  isoWeekday: number;
}

/**
 * Extracts the user's local calendar date and ISO weekday using `Intl.DateTimeFormat`
 * for the given IANA timezone. Never relies on server local time or fixed 24h day offsets.
 */
export function getLocalCalendarDate(now: Date, timeZone: string): LocalCalendarDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const isoWeekday = WEEKDAY_MAP[map.weekday ?? ""];
  if (!year || !month || !day || !isoWeekday) {
    throw new Error(`Failed to resolve local date for timezone "${timeZone}"`);
  }

  const localDateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    year,
    month,
    day,
    isoWeekday,
    localDateStr,
    localDate: new Date(`${localDateStr}T00:00:00.000Z`),
  };
}

/**
 * Pure calendar subtraction in UTC (immune to DST transitions) to find the YYYY-MM-DD
 * of the start of the weekly period containing `cal`.
 */
export function getWeekStartDateStr(cal: LocalCalendarDate, weekStartsOn = 1): string {
  const offset = (cal.isoWeekday - weekStartsOn + 7) % 7;
  const startUtc = new Date(Date.UTC(cal.year, cal.month - 1, cal.day - offset));
  return startUtc.toISOString().slice(0, 10);
}

/** Shifts a YYYY-MM-DD calendar date by `deltaDays` using pure UTC calendar math (immune to DST). */
export function shiftLocalDateStr(localDateStr: string, deltaDays: number): string {
  const [y, m, d] = localDateStr.split("-").map(Number);
  const shifted = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return shifted.toISOString().slice(0, 10);
}

/** Converts a YYYY-MM-DD calendar date string to a midnight-UTC Date for `@db.Date` columns. */
export function localDateFromStr(localDateStr: string): Date {
  return new Date(`${localDateStr}T00:00:00.000Z`);
}

/** Formats a Prisma `@db.Date` value as YYYY-MM-DD. */
export function toLocalDateStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Exact number of calendar days from `fromStr` to `toStr` (0 when equal). */
export function daysBetweenLocalDates(fromStr: string, toStr: string): number {
  const fromMs = Date.parse(`${fromStr}T00:00:00Z`);
  const toMs = Date.parse(`${toStr}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Computes the completion `periodKey` and checks schedule eligibility for a quest
 * against the user's IANA timezone.
 */
export function resolveQuestPeriod(
  questType: QuestType,
  schedule: unknown,
  timeZone: string,
  now = new Date(),
): QuestPeriod {
  const cal = getLocalCalendarDate(now, timeZone);
  const sched = (schedule && typeof schedule === "object" ? schedule : {}) as Record<string, unknown>;

  if (questType === "DAILY") {
    const daysOfWeek = Array.isArray(sched.daysOfWeek) ? (sched.daysOfWeek as number[]) : undefined;
    if (daysOfWeek && daysOfWeek.length > 0 && !daysOfWeek.includes(cal.isoWeekday)) {
      throw conflict("This quest is not scheduled for today", "QUEST_NOT_SCHEDULED_TODAY");
    }
    return {
      periodKey: cal.localDateStr,
      localDateStr: cal.localDateStr,
      localDate: cal.localDate,
      isoWeekday: cal.isoWeekday,
    };
  }

  if (questType === "WEEKLY") {
    const rawStart = sched.weekStartsOn;
    const weekStartsOn = typeof rawStart === "number" && rawStart >= 1 && rawStart <= 7 ? rawStart : 1;
    return {
      periodKey: getWeekStartDateStr(cal, weekStartsOn),
      localDateStr: cal.localDateStr,
      localDate: cal.localDate,
      isoWeekday: cal.isoWeekday,
    };
  }

  // MAIN: fixed period key; dueDate is only an informational target, not an expiration cutoff.
  return {
    periodKey: "MAIN",
    localDateStr: cal.localDateStr,
    localDate: cal.localDate,
    isoWeekday: cal.isoWeekday,
  };
}
