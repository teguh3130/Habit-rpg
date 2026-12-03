import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { setAccessToken } from "../lib/api";
import { getUserLocalDateInfo } from "../lib/date";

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

const baseUser = {
  id: "u1",
  email: "aria@example.test",
  emailVerifiedAt: null,
  displayName: "Aria",
  timezone: "UTC",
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
    totalXp: 120,
    level: 2,
    currentLevelXp: 20,
    nextLevelXp: 150,
    progressToNextLevel: 20 / 150,
  },
  createdAt: "2026-12-02T00:00:00.000Z",
};

function renderDashboard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/app"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7C Dashboard & Real Data Integration", () => {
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

  it("renders character, streak, today's quests, weekly progress, achievements, and handles quest completion", async () => {
    const todayInfo = getUserLocalDateInfo("UTC");
    const otherWeekday = todayInfo.isoWeekday === 7 ? 1 : todayInfo.isoWeekday + 1;

    let totalXp = 120;
    let level = 2;
    let completedToday = 1;
    let completeCalls = 0;

    const quests = [
      {
        id: "q1",
        templateId: null,
        isBuiltIn: false,
        title: "Morning Hydration",
        description: "Drink 500ml water",
        category: "HEALTH",
        questType: "DAILY",
        xpReward: 40,
        schedule: { daysOfWeek: [todayInfo.isoWeekday] },
        isActive: true,
        archivedAt: null,
        completionCount: 3,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "q2",
        templateId: null,
        isBuiltIn: false,
        title: "Off-Day Quest",
        description: "Should be filtered out today",
        category: "STUDY",
        questType: "DAILY",
        xpReward: 25,
        schedule: { daysOfWeek: [otherWeekday] },
        isActive: true,
        archivedAt: null,
        completionCount: 0,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      }
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: {
            accessToken: "jwt-1",
            accessTokenExpiresAt: "2026-12-02T01:00:00.000Z",
            user: baseUser,
          },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: baseUser });
      }
      if (url.endsWith("/characters/me")) {
        return jsonResponse(200, {
          success: true,
          data: {
            ...baseUser.character,
            totalXp,
            level,
            currentLevelXp: totalXp === 160 ? 10 : 20,
            nextLevelXp: 150,
            progressToNextLevel: totalXp === 160 ? 10 / 150 : 20 / 150,
          },
        });
      }
      if (url.endsWith("/streaks/me")) {
        return jsonResponse(200, {
          success: true,
          data: {
            currentStreak: completedToday >= 2 ? 5 : 4,
            bestStreak: 7,
            lastQualifiedDate: todayInfo.localDateStr,
            today: {
              localDate: todayInfo.localDateStr,
              completedDailyQuests: completedToday,
              requiredDailyQuests: 2,
              isQualified: completedToday >= 2,
            },
          },
        });
      }
      if (url.includes("/quests?")) {
        return jsonResponse(200, {
          success: true,
          data: { items: quests, page: 1, pageSize: 50, total: 2, totalPages: 1 },
        });
      }
      if (url.endsWith("/quests/q1/complete")) {
        completeCalls++;
        await new Promise((r) => setTimeout(r, 20));
        totalXp = 160;
        level = 3;
        completedToday = 2;
        return jsonResponse(200, {
          success: true,
          data: {
            quest: quests[0],
            completion: {
              id: "comp1",
              questId: "q1",
              periodKey: todayInfo.localDateStr,
              localDate: todayInfo.localDateStr,
              completedAt: "2026-12-02T09:00:00.000Z",
              xpAwarded: 40,
            },
            xp: {
              awarded: 40,
              totalXp: 160,
              level: 3,
              previousLevel: 2,
              leveledUp: true,
              currentLevelXp: 10,
              nextLevelXp: 150,
              progressToNextLevel: 10 / 150,
            },
          },
        });
      }
      if (url.endsWith("/achievements")) {
        return jsonResponse(200, {
          success: true,
          data: {
            items: [
              {
                id: "a1",
                key: "first_quest",
                name: "First Steps",
                description: "Complete your first quest",
                category: "QUESTS",
                conditionType: "TOTAL_QUESTS_COMPLETED",
                conditionValue: 1,
                rewardCosmeticId: null,
                progress: { current: 1, target: 1 },
                unlocked: true,
                unlockedAt: "2026-12-01T00:00:00.000Z",
              },
              {
                id: "a2",
                key: "streak_7",
                name: "Week Warrior",
                description: "Reach a 7-day streak",
                category: "STREAK",
                conditionType: "STREAK_DAYS",
                conditionValue: 7,
                rewardCosmeticId: null,
                progress: { current: 4, target: 7 },
                unlocked: false,
                unlockedAt: null,
              },
            ],
          },
        });
      }
      if (url.endsWith("/statistics/overview")) {
        return jsonResponse(200, {
          success: true,
          data: {
            character: { level, totalXp, currentLevelXp: 20, nextLevelXp: 150, xpRemainingToNextLevel: 130, progressPercentage: 13 },
            streak: { currentStreak: 4, bestStreak: 7, lastQualifiedDate: todayInfo.localDateStr, today: { localDate: todayInfo.localDateStr, completedDailyQuests: completedToday, requiredDailyQuests: 2, qualified: completedToday >= 2 } },
            xp: { today: 40, thisWeek: 180, thisMonth: 400, total: totalXp },
            quests: {
              activeCount: 2,
              archivedCount: 0,
              totalCompleted: 10,
              byType: { DAILY: 8, WEEKLY: 2, MAIN: 0 },
              byCategory: { HEALTH: 6, STUDY: 4, WORK: 0, FITNESS: 0, MINDFULNESS: 0, CREATIVITY: 0, SOCIAL: 0, FINANCE: 0 },
              todayDailyProgress: { completed: completedToday, scheduled: 1, completionRate: 1 },
            },
            achievements: { total: 2, unlocked: 1, locked: 1, recentUnlocked: [] },
          },
        });
      }
      if (url.includes("/statistics/quests?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            activeCount: 2,
            archivedCount: 0,
            totalCompleted: 6,
            byType: { DAILY: 5, WEEKLY: 1, MAIN: 0 },
            byCategory: { HEALTH: 4, STUDY: 2, WORK: 0, FITNESS: 0, MINDFULNESS: 0, CREATIVITY: 0, SOCIAL: 0, FINANCE: 0 },
            todayDailyProgress: { completed: completedToday, scheduled: 1, completionRate: 1 },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    // Header & Character Folio
    expect(await screen.findByText("Welcome, Aria")).toBeTruthy();
    expect(screen.getAllByText("Aria the Bold").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("120")).toBeTruthy();

    // Streak & Achievements & Weekly Progress
    expect(await screen.findByText("1 / 2 Daily Quests")).toBeTruthy();
    expect(await screen.findByText("First Steps")).toBeTruthy();
    expect(screen.getByText(/Week Warrior/)).toBeTruthy();
    expect(await screen.findByText("180")).toBeTruthy();

    // Today's Quest filtering
    expect(screen.getByText("Morning Hydration")).toBeTruthy();
    expect(screen.queryByText("Off-Day Quest")).toBeNull();

    // Complete quest + double-submit prevention
    const completeBtn = screen.getByRole("button", { name: "Complete" });
    fireEvent.click(completeBtn);
    fireEvent.click(completeBtn);

    expect(
      await screen.findByText(/Completed "Morning Hydration" for \+40 XP\. Level Up! Reached Level 3\./i),
    ).toBeTruthy();
    expect(completeCalls).toBe(1);

    // Refetched character & streak state
    await waitFor(() => {
      expect(screen.getByText("160")).toBeTruthy();
      expect(screen.getByText("2 / 2 Daily Quests")).toBeTruthy();
    });
  });

  it("shows empty state when no daily quests are scheduled and isolates partial API errors", async () => {
    const todayInfo = getUserLocalDateInfo("UTC");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-2", accessTokenExpiresAt: "2026-12-02T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: baseUser });
      }
      if (url.endsWith("/characters/me")) return jsonResponse(200, { success: true, data: baseUser.character });
      if (url.endsWith("/streaks/me")) {
        return jsonResponse(500, { success: false, error: { code: "INTERNAL_ERROR", message: "Streak unavailable" } });
      }
      if (url.includes("/quests?")) {
        return jsonResponse(200, { success: true, data: { items: [], page: 1, pageSize: 50, total: 0, totalPages: 1 } });
      }
      if (url.endsWith("/achievements")) return jsonResponse(200, { success: true, data: { items: [] } });
      if (url.endsWith("/statistics/overview")) {
        return jsonResponse(200, {
          success: true,
          data: {
            character: { level: 2, totalXp: 120, currentLevelXp: 20, nextLevelXp: 150, xpRemainingToNextLevel: 130, progressPercentage: 13 },
            streak: { currentStreak: 0, bestStreak: 0, lastQualifiedDate: null, today: { localDate: todayInfo.localDateStr, completedDailyQuests: 0, requiredDailyQuests: 2, qualified: false } },
            xp: { today: 0, thisWeek: 0, thisMonth: 0, total: 120 },
            quests: {
              activeCount: 0,
              archivedCount: 0,
              totalCompleted: 0,
              byType: { DAILY: 0, WEEKLY: 0, MAIN: 0 },
              byCategory: { HEALTH: 0, STUDY: 0, WORK: 0, FITNESS: 0, MINDFULNESS: 0, CREATIVITY: 0, SOCIAL: 0, FINANCE: 0 },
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
            byCategory: { HEALTH: 0, STUDY: 0, WORK: 0, FITNESS: 0, MINDFULNESS: 0, CREATIVITY: 0, SOCIAL: 0, FINANCE: 0 },
            todayDailyProgress: { completed: 0, scheduled: 0, completionRate: null },
          },
        });
      }
      throw new Error(`Unexpected: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    expect(await screen.findByText("Welcome, Aria")).toBeTruthy();
    expect(await screen.findByText("Could not load streak status.")).toBeTruthy();
    expect(screen.getByText("No active Daily Quests scheduled for today")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Quest Journal" }).getAttribute("href")).toBe("/quests");
    expect(screen.getAllByText("Aria the Bold").length).toBeGreaterThanOrEqual(1);

    // Theme switching works on dashboard
    fireEvent.click(screen.getByTitle("Light Fantasy"));
    expect(document.documentElement.dataset.theme).toBe("light-fantasy");
  });

  it("displays an error banner if completing a quest fails", async () => {
    const todayInfo = getUserLocalDateInfo("UTC");

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-3", accessTokenExpiresAt: "2026-12-02T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: baseUser });
      }
      if (url.endsWith("/characters/me")) return jsonResponse(200, { success: true, data: baseUser.character });
      if (url.endsWith("/streaks/me")) {
        return jsonResponse(200, {
          success: true,
          data: { currentStreak: 0, bestStreak: 0, lastQualifiedDate: null, today: { localDate: todayInfo.localDateStr, completedDailyQuests: 0, requiredDailyQuests: 2, qualified: false } },
        });
      }
      if (url.includes("/quests?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            items: [{
              id: "q1",
              templateId: null,
              isBuiltIn: false,
              title: "Evening Read",
              description: "",
              category: "STUDY",
              questType: "DAILY",
              xpReward: 30,
              schedule: null,
              isActive: true,
              archivedAt: null,
              completionCount: 0,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            }],
            page: 1,
            pageSize: 50,
            total: 1,
            totalPages: 1,
          },
        });
      }
      if (url.endsWith("/quests/q1/complete")) {
        return jsonResponse(500, { success: false, error: { code: "SERVER_ERROR", message: "Database timeout" } });
      }
      if (url.endsWith("/achievements")) return jsonResponse(200, { success: true, data: { items: [] } });
      if (url.endsWith("/statistics/overview")) {
        return jsonResponse(200, {
          success: true,
          data: {
            character: { level: 2, totalXp: 120, currentLevelXp: 20, nextLevelXp: 150, xpRemainingToNextLevel: 130, progressPercentage: 13 },
            streak: { currentStreak: 0, bestStreak: 0, lastQualifiedDate: null, today: { localDate: todayInfo.localDateStr, completedDailyQuests: 0, requiredDailyQuests: 2, qualified: false } },
            xp: { today: 0, thisWeek: 0, thisMonth: 0, total: 120 },
            quests: {
              activeCount: 1,
              archivedCount: 0,
              totalCompleted: 0,
              byType: { DAILY: 0, WEEKLY: 0, MAIN: 0 },
              byCategory: { HEALTH: 0, STUDY: 0, WORK: 0, FITNESS: 0, MINDFULNESS: 0, CREATIVITY: 0, SOCIAL: 0, FINANCE: 0 },
              todayDailyProgress: { completed: 0, scheduled: 1, completionRate: 0 },
            },
            achievements: { total: 0, unlocked: 0, locked: 0, recentUnlocked: [] },
          },
        });
      }
      if (url.includes("/statistics/quests?")) {
        return jsonResponse(200, {
          success: true,
          data: {
            activeCount: 1,
            archivedCount: 0,
            totalCompleted: 0,
            byType: { DAILY: 0, WEEKLY: 0, MAIN: 0 },
            byCategory: { HEALTH: 0, STUDY: 0, WORK: 0, FITNESS: 0, MINDFULNESS: 0, CREATIVITY: 0, SOCIAL: 0, FINANCE: 0 },
            todayDailyProgress: { completed: 0, scheduled: 1, completionRate: 0 },
          },
        });
      }
      throw new Error(`Unexpected: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();
    const completeBtn = await screen.findByRole("button", { name: "Complete" }, { timeout: 4000 });
    fireEvent.click(completeBtn);

    expect((await screen.findByRole("alert")).textContent).toContain("Database timeout");
    expect(screen.getByRole("button", { name: "Complete" })).toBeTruthy();
  });
});
