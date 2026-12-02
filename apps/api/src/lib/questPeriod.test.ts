import { describe, expect, it } from "vitest";
import { getLocalCalendarDate, getWeekStartDateStr, resolveQuestPeriod } from "./questPeriod.js";

describe("questPeriod", () => {
  it("resolves local calendar date across timezones around midnight", () => {
    // 2026-12-01 18:30:00 UTC == 2026-12-02 01:30:00 Asia/Jakarta (UTC+7)
    const now = new Date("2026-12-01T18:30:00.000Z");
    const utc = getLocalCalendarDate(now, "UTC");
    const jkt = getLocalCalendarDate(now, "Asia/Jakarta");

    expect(utc.localDateStr).toBe("2026-12-01");
    expect(utc.isoWeekday).toBe(2); // Tuesday
    expect(jkt.localDateStr).toBe("2026-12-02");
    expect(jkt.isoWeekday).toBe(3); // Wednesday
  });

  it("handles DST spring-forward and fall-back days without 24h drift", () => {
    // US Eastern DST spring-forward: 2026-03-08 (23-hour day)
    const spring = getLocalCalendarDate(new Date("2026-03-08T12:00:00.000Z"), "America/New_York");
    expect(spring.localDateStr).toBe("2026-03-08");
    expect(spring.isoWeekday).toBe(7); // Sunday
    // Next week starts Monday 2026-03-02 for default weekStartsOn=1
    expect(getWeekStartDateStr(spring, 1)).toBe("2026-03-02");

    // US Eastern DST fall-back: 2026-11-01 (25-hour day)
    const fall = getLocalCalendarDate(new Date("2026-11-01T12:00:00.000Z"), "America/New_York");
    expect(fall.localDateStr).toBe("2026-11-01");
    expect(fall.isoWeekday).toBe(7);
    expect(getWeekStartDateStr(fall, 1)).toBe("2026-10-26");
  });

  it("computes DAILY periodKey and enforces daysOfWeek", () => {
    // Wednesday 2026-12-02 in Asia/Jakarta
    const wed = new Date("2026-12-02T03:00:00.000Z");
    expect(resolveQuestPeriod("DAILY", null, "Asia/Jakarta", wed).periodKey).toBe("2026-12-02");
    expect(resolveQuestPeriod("DAILY", { daysOfWeek: [1, 3, 5] }, "Asia/Jakarta", wed).periodKey).toBe("2026-12-02");
    expect(() => resolveQuestPeriod("DAILY", { daysOfWeek: [1, 5] }, "Asia/Jakarta", wed)).toThrow(
      "This quest is not scheduled for today",
    );
  });

  it("computes WEEKLY periodKey with default Monday and custom weekStartsOn", () => {
    // Wednesday 2026-12-02 (isoWeekday = 3)
    const wed = new Date("2026-12-02T10:00:00.000Z");
    expect(resolveQuestPeriod("WEEKLY", null, "UTC", wed).periodKey).toBe("2026-11-30"); // Monday
    expect(resolveQuestPeriod("WEEKLY", { weekStartsOn: 7 }, "UTC", wed).periodKey).toBe("2026-11-29"); // Sunday
    expect(resolveQuestPeriod("WEEKLY", { weekStartsOn: 3 }, "UTC", wed).periodKey).toBe("2026-12-02"); // Wednesday

    // Sunday 2026-12-06: same week for Monday-start, NEW week for Sunday-start
    const sun = new Date("2026-12-06T10:00:00.000Z");
    expect(resolveQuestPeriod("WEEKLY", { weekStartsOn: 1 }, "UTC", sun).periodKey).toBe("2026-11-30");
    expect(resolveQuestPeriod("WEEKLY", { weekStartsOn: 7 }, "UTC", sun).periodKey).toBe("2026-12-06");
  });

  it("computes fixed MAIN periodKey regardless of past dueDate", () => {
    const now = new Date("2026-12-02T10:00:00.000Z");
    const period = resolveQuestPeriod("MAIN", { dueDate: "2020-01-01" }, "Asia/Jakarta", now);
    expect(period.periodKey).toBe("MAIN");
    expect(period.localDateStr).toBe("2026-12-02");
  });
});
