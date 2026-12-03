import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { setAccessToken } from "../lib/api";
import { getUserLocalDateInfo, shiftIsoDate } from "../lib/date";

const store = new Map<string, string>();
const memoryStorage: Storage = {
  get length() {
    return store.size;
  },
  clear: () => store.clear(),
  getItem: (k) => store.get(k) ?? null,
  key: (i) => [...store.keys()][i] ?? null,
  removeItem: (k) => {
    store.delete(k);
  },
  setItem: (k, v) => {
    store.set(k, String(v));
  },
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const makeUser = (timezone = "UTC") => ({
  id: "u1",
  email: "aria@example.test",
  emailVerifiedAt: null,
  displayName: "Aria",
  timezone,
  dailyStreakTarget: 2,
  theme: "dark-fantasy" as const,
  character: {
    id: "c1",
    characterName: "Aria the Bold",
    avatarId: "avatar_wanderer",
    frameId: null,
    titleId: "title_novice",
    badgeId: null,
    decorationId: null,
    totalXp: 350,
    level: 3,
    currentLevelXp: 50,
    nextLevelXp: 300,
    progressToNextLevel: 50 / 300,
  },
  createdAt: "2026-12-01T00:00:00.000Z",
});

function renderStatsPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/statistics"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7F Statistics, Experience Analytics & Activity Calendar", () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", memoryStorage);
    vi.stubGlobal("sessionStorage", memoryStorage);
    setAccessToken(null);
    document.documentElement.dataset.theme = "dark-fantasy";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders overview, quest analytics, experience chart, activity calendar, and handles filter/month changes", async () => {
    const user = makeUser("Asia/Tokyo");
    const todayInfo = getUserLocalDateInfo("Asia/Tokyo");
    const todayStr = todayInfo.localDateStr;
    const requestedUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-s1", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user },
        });
      }
      if (url.endsWith("/users/me")) return jsonResponse(200, { success: true, data: user });
      if (url.endsWith("/statistics/overview")) {
        return jsonResponse(200, {
          success: true,
          data: {
            character: { level: 3, totalXp: 350, currentLevelXp: 50, nextLevelXp: 300, xpRemainingToNextLevel: 250, progressPercentage: 17 },
            streak: { currentStreak: 4, bestStreak: 9, lastQualifiedDate: todayStr, today: { localDate: todayStr, completedDailyQuests: 2, requiredDailyQuests: 2, isQualified: true } },
            xp: { today: 60, thisWeek: 180, thisMonth: 350, total: 350 },
            quests: {
              activeCount: 4,
              archivedCount: 1,
              totalCompleted: 22,
              byType: { DAILY: 15, WEEKLY: 5, MAIN: 2 },
              byCategory: { LEARNING: 8, HEALTH_FITNESS: 6, CREATIVITY: 2, READING: 3, PRODUCTIVITY: 2, PERSONAL_DEVELOPMENT: 1 },
              todayDailyProgress: { completed: 2, scheduled: 2, completionRate: 100 },
            },
            achievements: { total: 5, unlocked: 2, locked: 3, recentUnlocked: [] },
          },
        });
      }
      if (url.includes("/statistics/quests?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            activeCount: 4,
            archivedCount: 1,
            totalCompleted: 14,
            byType: { DAILY: 10, WEEKLY: 3, MAIN: 1 },
            byCategory: { LEARNING: 6, HEALTH_FITNESS: 4, CREATIVITY: 1, READING: 2, PRODUCTIVITY: 1, PERSONAL_DEVELOPMENT: 0 },
            todayDailyProgress: { completed: 2, scheduled: 2, completionRate: 100 },
          },
        });
      }
      if (url.includes("/statistics/experience?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            from: shiftIsoDate(todayStr, -29),
            to: todayStr,
            granularity: url.includes("granularity=weekly") ? "weekly" : "daily",
            totalXpInRange: 210,
            series: [
              { periodStart: shiftIsoDate(todayStr, -2), xp: 90 },
              { periodStart: todayStr, xp: 120 },
            ],
          },
        });
      }
      if (url.includes("/statistics/activity?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            from: todayStr.slice(0, 8) + "01",
            to: todayStr,
            qualifiedDays: 1,
            totalDays: 3,
            qualificationRate: 33,
            days: [
              { localDate: todayStr, questsCompleted: 2, xpEarned: 60, dailyQuestsCompleted: 2, dailyTarget: 2, isQualified: true },
            ],
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderStatsPage();

    // Overview & Timezone
    expect(await screen.findByText(/Asia\/Tokyo/)).toBeTruthy();
    expect(await screen.findByText("100%")).toBeTruthy();
    expect(screen.getByText("9d")).toBeTruthy();
    expect(screen.getByText("210 XP")).toBeTruthy();
    expect(screen.getByText("180 XP")).toBeTruthy();

    // Preset change to Last 7 Days
    fireEvent.click(screen.getByRole("button", { name: "Last 7 Days" }));
    const expected7From = shiftIsoDate(todayStr, -6);
    expect(await screen.findByText(`${expected7From} → ${todayStr}`)).toBeTruthy();
    expect(requestedUrls.some((u) => u.includes(`/statistics/quests?from=${expected7From}&to=${todayStr}`))).toBe(true);

    // Granularity toggle
    fireEvent.click(screen.getByRole("button", { name: "weekly" }));
    expect(requestedUrls.some((u) => u.includes("granularity=weekly"))).toBe(true);

    // Activity calendar day selection (empty day vs active day)
    const day1Btn = screen.getByRole("button", { name: new RegExp(`${todayStr.slice(0, 8)}01,`) });
    fireEvent.click(day1Btn);
    expect(screen.getByText(new RegExp(`${todayStr.slice(0, 8)}01`))).toBeTruthy();

    // Prev Month navigation
    fireEvent.click(screen.getByRole("button", { name: "Previous Month" }));
    expect(requestedUrls.filter((u) => u.includes("/statistics/activity?")).length).toBeGreaterThanOrEqual(2);
  });

  it("validates custom date ranges (from > to, future date, >366 days) and handles loading/error states", async () => {
    const user = makeUser("UTC");
    const todayStr = getUserLocalDateInfo("UTC").localDateStr;
    let overviewCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-s2", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user },
        });
      }
      if (url.endsWith("/users/me")) return jsonResponse(200, { success: true, data: user });
      if (url.endsWith("/statistics/overview")) {
        overviewCalls++;
        if (overviewCalls === 1) {
          return jsonResponse(500, { success: false, error: { code: "SERVER_ERROR", message: "Stats down" } });
        }
        return jsonResponse(200, {
          success: true,
          data: {
            character: { level: 1, totalXp: 0, currentLevelXp: 0, nextLevelXp: 100, xpRemainingToNextLevel: 100, progressPercentage: 0 },
            streak: { currentStreak: 0, bestStreak: 0, lastQualifiedDate: null, today: { localDate: todayStr, completedDailyQuests: 0, requiredDailyQuests: 2, isQualified: false } },
            xp: { today: 0, thisWeek: 0, thisMonth: 0, total: 0 },
            quests: {
              activeCount: 0,
              archivedCount: 0,
              totalCompleted: 0,
              byType: { DAILY: 0, WEEKLY: 0, MAIN: 0 },
              byCategory: { LEARNING: 0, HEALTH_FITNESS: 0, CREATIVITY: 0, READING: 0, PRODUCTIVITY: 0, PERSONAL_DEVELOPMENT: 0 },
              todayDailyProgress: { completed: 0, scheduled: 0, completionRate: null },
            },
            achievements: { total: 0, unlocked: 0, locked: 0, recentUnlocked: [] },
          },
        });
      }
      if (url.includes("/statistics/quests?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            activeCount: 0,
            archivedCount: 0,
            totalCompleted: 0,
            byType: { DAILY: 0, WEEKLY: 0, MAIN: 0 },
            byCategory: { LEARNING: 0, HEALTH_FITNESS: 0, CREATIVITY: 0, READING: 0, PRODUCTIVITY: 0, PERSONAL_DEVELOPMENT: 0 },
            todayDailyProgress: { completed: 0, scheduled: 0, completionRate: null },
          },
        });
      }
      if (url.includes("/statistics/experience?")) {
        return jsonResponse(200, {
          success: true,
          data: { from: todayStr, to: todayStr, granularity: "daily", totalXpInRange: 0, series: [] },
        });
      }
      if (url.includes("/statistics/activity?")) {
        return jsonResponse(200, {
          success: true,
          data: { from: todayStr, to: todayStr, qualifiedDays: 0, totalDays: 0, qualificationRate: 0, days: [] },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderStatsPage();

    expect(await screen.findByText("Could not load overview statistics.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]!);
    expect(await screen.findByText("No XP earned during this date range yet.")).toBeTruthy();

    // Custom range validations
    fireEvent.click(screen.getByRole("button", { name: "Custom Range" }));
    const fromInput = screen.getByLabelText("From date");
    const toInput = screen.getByLabelText("To date");

    // 1. from > to
    fireEvent.change(fromInput, { target: { value: todayStr } });
    fireEvent.change(toInput, { target: { value: shiftIsoDate(todayStr, -5) } });
    expect(await screen.findByText("'From' date must be on or before 'To' date.")).toBeTruthy();

    // 2. future date
    fireEvent.change(fromInput, { target: { value: todayStr } });
    fireEvent.change(toInput, { target: { value: shiftIsoDate(todayStr, 2) } });
    expect(await screen.findByText("Cannot select a future date.")).toBeTruthy();

    // 3. > 366 days
    fireEvent.change(fromInput, { target: { value: shiftIsoDate(todayStr, -400) } });
    fireEvent.change(toInput, { target: { value: todayStr } });
    expect(await screen.findByText("Date range cannot exceed 366 days.")).toBeTruthy();
  });
});
