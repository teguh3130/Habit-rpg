import { useMemo, useState } from "react";
import type { ActivityDayDto, ActivityStatisticsDto } from "@habit-rpg/shared";
import { getMonthCalendarMeta, type MonthCalendarMeta } from "../../lib/date";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Panel } from "../ui/Panel";

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function intensityClass(day: ActivityDayDto | undefined): string {
  const count = day?.questsCompleted ?? 0;
  if (count <= 0) {
    return "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-muted)]";
  }
  if (count === 1) {
    return "border-[var(--accent-emerald)]/35 bg-[var(--accent-emerald-soft)] text-[var(--text-primary)]";
  }
  if (count <= 3) {
    return "border-[var(--accent-emerald)]/70 bg-[var(--accent-emerald)]/30 text-[var(--text-primary)]";
  }
  return "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold";
}

export function ActivityCalendar({
  meta,
  todayLocalDateStr,
  canGoNextMonth,
  onPrevMonth,
  onNextMonth,
  activity,
  isLoading,
  isError,
  onRetry,
}: {
  meta: MonthCalendarMeta;
  todayLocalDateStr: string;
  canGoNextMonth: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  activity?: ActivityStatisticsDto;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const dayMap = useMemo(() => {
    const map = new Map<string, ActivityDayDto>();
    for (const d of activity?.days ?? []) {
      map.set(d.localDate, d);
    }
    return map;
  }, [activity?.days]);

  const leadingBlanks = meta.startWeekdayIso - 1;
  const cells = useMemo(() => {
    const list: Array<{ dayNum: number; dateStr: string } | null> = [];
    for (let i = 0; i < leadingBlanks; i++) list.push(null);
    for (let d = 1; d <= meta.daysInMonth; d++) {
      const dateStr = `${String(meta.year).padStart(4, "0")}-${String(meta.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      list.push({ dayNum: d, dateStr });
    }
    return list;
  }, [leadingBlanks, meta.daysInMonth, meta.month, meta.year]);

  const activeSelectedDate =
    selectedDate && selectedDate.startsWith(meta.monthStart.slice(0, 7))
      ? selectedDate
      : null;
  const selectedInfo = activeSelectedDate ? dayMap.get(activeSelectedDate) : undefined;

  return (
    <Panel
      eyebrow="Daily Discipline"
      title={`Activity Calendar — ${meta.monthLabel}`}
      headerRight={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={onPrevMonth} aria-label="Previous Month">
            Prev
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!canGoNextMonth}
            onClick={onNextMonth}
            aria-label="Next Month"
          >
            Next
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <p className="py-6 text-sm text-[var(--text-muted)]">Loading activity calendar…</p>
      ) : isError ? (
        <div className="space-y-3 py-2 text-sm">
          <p className="text-[var(--accent-crimson)]">Could not load activity calendar.</p>
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="tabular-nums">
              Qualified days: <strong className="text-[var(--text-primary)]">{activity?.qualifiedDays ?? 0}</strong> / {activity?.totalDays ?? 0} ({activity?.qualificationRate ?? 0}%)
            </span>
            <div className="flex flex-wrap items-center gap-2" aria-label="Activity intensity legend">
              <span className="text-[var(--text-muted)]">Legend:</span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-inset)]" /> 0
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-[var(--accent-emerald)]/35 bg-[var(--accent-emerald-soft)]" /> 1
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-[var(--accent-emerald)]/70 bg-[var(--accent-emerald)]/30" /> 2–3
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-3 w-3 rounded border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]" /> 4+
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {WEEKDAY_HEADERS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((cell, idx) => {
              if (!cell) {
                return <div key={`blank-${idx}`} className="h-12 rounded-md" aria-hidden="true" />;
              }
              const isFuture = cell.dateStr > todayLocalDateStr;
              const day = isFuture ? undefined : dayMap.get(cell.dateStr);
              const count = day?.questsCompleted ?? 0;
              const isSelected = activeSelectedDate === cell.dateStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={isFuture}
                  onClick={() => setSelectedDate(cell.dateStr)}
                  title={`${cell.dateStr}: ${count} completion${count === 1 ? "" : "s"}`}
                  aria-label={`${cell.dateStr}, ${count} quest completions`}
                  className={`flex h-12 cursor-pointer flex-col items-center justify-center rounded-md border text-xs transition-colors disabled:cursor-default disabled:opacity-40 ${intensityClass(day)} ${
                    isSelected ? "ring-2 ring-[var(--accent-gold)]" : ""
                  }`}
                >
                  <span className="tabular-nums leading-none">{cell.dayNum}</span>
                  <span className="tabular-nums mt-1 text-[10px] opacity-85">
                    {isFuture ? "—" : count}
                  </span>
                </button>
              );
            })}
          </div>

          {activeSelectedDate && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-2.5 text-xs">
              <div>
                <span className="font-semibold text-[var(--text-primary)]">{activeSelectedDate}</span>
                <span className="ml-2 text-[var(--text-secondary)] tabular-nums">
                  {selectedInfo?.questsCompleted ?? 0} quests completed · {selectedInfo?.xpEarned ?? 0} XP earned
                </span>
              </div>
              {selectedInfo?.isQualified ? (
                <Badge tone="emerald">Streak Qualified</Badge>
              ) : (
                <Badge tone="neutral">
                  {selectedInfo?.dailyQuestsCompleted ?? 0} / {selectedInfo?.dailyTarget ?? 0} daily
                </Badge>
              )}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

export { getMonthCalendarMeta };
