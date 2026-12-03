const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export interface UserLocalDateInfo {
  localDateStr: string;
  mondayWeekStartStr: string;
  isoWeekday: number;
  formattedDate: string;
  greeting: string;
}

/** Formats local date, weekday, Monday week-start, and time-of-day greeting in `timeZone`. */
export function getUserLocalDateInfo(timeZone: string, now = new Date()): UserLocalDateInfo {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const isoWeekday = WEEKDAY_MAP[map.weekday ?? ""] ?? 1;

  const localDateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const mondayUtc = new Date(Date.UTC(year, month - 1, day - (isoWeekday - 1)));
  const mondayWeekStartStr = mondayUtc.toISOString().slice(0, 10);

  const formattedDate = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(now);

  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return {
    localDateStr,
    mondayWeekStartStr,
    isoWeekday,
    formattedDate,
    greeting,
  };
}

/** Shifts a YYYY-MM-DD calendar date by `deltaDays` without local timezone drift. */
export function shiftIsoDate(isoDateStr: string, deltaDays: number): string {
  const [y, m, d] = isoDateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return utc.toISOString().slice(0, 10);
}

/** Inclusive number of calendar days between `from` and `to` (YYYY-MM-DD). */
export function diffIsoDaysInclusive(from: string, to: string): number {
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000) + 1;
}

export interface MonthCalendarMeta {
  year: number;
  month: number;
  monthLabel: string;
  monthStart: string;
  monthEnd: string;
  daysInMonth: number;
  /** 1 = Monday .. 7 = Sunday */
  startWeekdayIso: number;
}

/** Computes calendar grid metadata for a given year and 1-based month. */
export function getMonthCalendarMeta(year: number, month: number): MonthCalendarMeta {
  const firstUtc = new Date(Date.UTC(year, month - 1, 1));
  const lastUtc = new Date(Date.UTC(year, month, 0));
  const daysInMonth = lastUtc.getUTCDate();
  const jsDay = firstUtc.getUTCDay(); // 0=Sun..6=Sat
  const startWeekdayIso = jsDay === 0 ? 7 : jsDay;

  const monthStart = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
  const monthEnd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(firstUtc);

  return {
    year,
    month,
    monthLabel,
    monthStart,
    monthEnd,
    daysInMonth,
    startWeekdayIso,
  };
}
