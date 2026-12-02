import { describe, expect, it } from "vitest";
import { getLocalCalendarDate, shiftLocalDateStr } from "../../lib/questPeriod.js";
import { computeEffectiveCurrentStreak, evaluateStreakTransition } from "./streak.service.js";

describe("streak calendar & evaluation unit tests", () => {
  it("handles month, year, and leap-year boundaries in shiftLocalDateStr", () => {
    expect(shiftLocalDateStr("2026-03-01", -1)).toBe("2026-02-28"); // non-leap year
    expect(shiftLocalDateStr("2024-03-01", -1)).toBe("2024-02-29"); // leap year
    expect(shiftLocalDateStr("2026-01-01", -1)).toBe("2025-12-31"); // year rollover
    expect(shiftLocalDateStr("2026-12-01", -1)).toBe("2026-11-30"); // month rollover
  });

  it("handles DST transitions without 24h drift", () => {
    // 2026-03-09 00:30 EDT (UTC-4) == 2026-03-09T04:30:00Z, yesterday was 2026-03-08 (23h day)
    const afterSpring = getLocalCalendarDate(new Date("2026-03-09T04:30:00.000Z"), "America/New_York");
    expect(afterSpring.localDateStr).toBe("2026-03-09");
    expect(shiftLocalDateStr(afterSpring.localDateStr, -1)).toBe("2026-03-08");

    // 2026-11-02 00:30 EST (UTC-5) == 2026-11-02T05:30:00Z, yesterday was 2026-11-01 (25h day)
    const afterFall = getLocalCalendarDate(new Date("2026-11-02T05:30:00.000Z"), "America/New_York");
    expect(afterFall.localDateStr).toBe("2026-11-02");
    expect(shiftLocalDateStr(afterFall.localDateStr, -1)).toBe("2026-11-01");
  });

  it("evaluates streak transitions: first day, consecutive, same day, gap, and bestStreak", () => {
    // First qualification ever
    expect(
      evaluateStreakTransition({ currentStreak: 0, bestStreak: 0, lastQualifiedDateStr: null }, "2026-12-02"),
    ).toEqual({ nextCurrent: 1, nextBest: 1, nextLastQualifiedDateStr: "2026-12-02" });

    // Consecutive day
    expect(
      evaluateStreakTransition({ currentStreak: 2, bestStreak: 2, lastQualifiedDateStr: "2026-12-01" }, "2026-12-02"),
    ).toEqual({ nextCurrent: 3, nextBest: 3, nextLastQualifiedDateStr: "2026-12-02" });

    // Same day (no double increment)
    expect(
      evaluateStreakTransition({ currentStreak: 3, bestStreak: 5, lastQualifiedDateStr: "2026-12-02" }, "2026-12-02"),
    ).toEqual({ nextCurrent: 3, nextBest: 5, nextLastQualifiedDateStr: "2026-12-02" });

    // Gap > 1 day: resets to 1, bestStreak never decreases
    expect(
      evaluateStreakTransition({ currentStreak: 4, bestStreak: 7, lastQualifiedDateStr: "2026-11-29" }, "2026-12-02"),
    ).toEqual({ nextCurrent: 1, nextBest: 7, nextLastQualifiedDateStr: "2026-12-02" });
  });

  it("preserves streak when timezone shifts westward (todayStr < lastQualifiedDateStr)", () => {
    expect(
      evaluateStreakTransition({ currentStreak: 4, bestStreak: 6, lastQualifiedDateStr: "2026-12-03" }, "2026-12-02"),
    ).toEqual({ nextCurrent: 4, nextBest: 6, nextLastQualifiedDateStr: "2026-12-03" });
  });

  it("lazy-evaluates effective currentStreak without mutating stored state", () => {
    expect(computeEffectiveCurrentStreak(5, null, "2026-12-02")).toBe(0);
    expect(computeEffectiveCurrentStreak(5, "2026-12-02", "2026-12-02")).toBe(5); // today
    expect(computeEffectiveCurrentStreak(5, "2026-12-01", "2026-12-02")).toBe(5); // yesterday (still alive)
    expect(computeEffectiveCurrentStreak(5, "2026-11-30", "2026-12-02")).toBe(0); // missed 2026-12-01
    expect(computeEffectiveCurrentStreak(5, "2026-12-03", "2026-12-02")).toBe(5); // timezone PRESERVE
  });
});
