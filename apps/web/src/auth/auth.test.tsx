import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { getAccessToken, setAccessToken } from "../lib/api";

const store = new Map<string, string>();
const memoryStorage: Storage = {
  get length() { return store.size; },
  clear: () => store.clear(),
  getItem: (k) => store.get(k) ?? null,
  key: (i) => [...store.keys()][i] ?? null,
  removeItem: (k) => { store.delete(k); },
  setItem: (k, v) => { store.set(k, String(v)); },
};

const fakeUser = {
  id: "u1",
  email: "aria@example.test",
  emailVerifiedAt: null,
  displayName: "Aria",
  timezone: "UTC",
  dailyStreakTarget: 3,
  theme: "dark-fantasy" as const,
  character: {
    id: "c1",
    characterName: "Aria the Bold",
    avatarId: "avatar_wanderer",
    frameId: null,
    titleId: "title_novice",
    badgeId: null,
    decorationId: null,
    totalXp: 50,
    level: 1,
    currentLevelXp: 50,
    nextLevelXp: 100,
    progressToNextLevel: 0.5,
  },
  createdAt: "2026-12-02T00:00:00.000Z",
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockDashboardUrl(url: string): Response | null {
  if (url.endsWith("/characters/me")) {
    return jsonResponse(200, { success: true, data: fakeUser.character });
  }
  if (url.endsWith("/streaks/me")) {
    return jsonResponse(200, {
      success: true,
      data: {
        currentStreak: 0,
        bestStreak: 0,
        lastQualifiedDate: null,
        today: {
          localDate: "2026-12-02",
          completedDailyQuests: 0,
          requiredDailyQuests: 3,
          qualified: false,
        },
      },
    });
  }
  if (url.includes("/quests?")) {
    return jsonResponse(200, {
      success: true,
      data: { items: [], page: 1, pageSize: 50, total: 0, totalPages: 1 },
    });
  }
  if (url.endsWith("/achievements")) {
    return jsonResponse(200, { success: true, data: { items: [] } });
  }
  if (url.endsWith("/statistics/overview")) {
    return jsonResponse(200, {
      success: true,
      data: {
        character: { level: 1, totalXp: 50, currentLevelXp: 50, nextLevelXp: 100, xpRemainingToNextLevel: 50, progressPercentage: 50 },
        streak: { currentStreak: 0, bestStreak: 0, lastQualifiedDate: null, today: { localDate: "2026-12-02", completedDailyQuests: 0, requiredDailyQuests: 3, qualified: false } },
        xp: { today: 0, thisWeek: 0, thisMonth: 0, total: 50 },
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
  return null;
}

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7B Auth UI & Session Integration", () => {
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

  it("restores session on load and renders protected /app route", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "restored-jwt", accessTokenExpiresAt: "2026-12-02T01:00:00.000Z", user: fakeUser },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: fakeUser });
      }
      const dash = mockDashboardUrl(url);
      if (dash) return dash;
      throw new Error(`Unexpected: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/app");
    expect(screen.getByText(/Unsealing the Guild Ledger/i)).toBeTruthy();
    expect(await screen.findByText("Welcome, Aria")).toBeTruthy();
    expect(screen.getAllByText("Aria the Bold").length).toBeGreaterThanOrEqual(1);
    expect(getAccessToken()).toBe("restored-jwt");
  });

  it("redirects unauthenticated /app access to /login after failed restoration", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Missing" } });
      }
      throw new Error(`Unexpected: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/app");
    expect(await screen.findByRole("heading", { name: "Return to the Guild Hall" })).toBeTruthy();
  });

  it("validates login form, prevents double submit, handles error, and logs in + logs out cleanly", async () => {
    let loginCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Missing" } });
      }
      if (url.endsWith("/auth/login")) {
        loginCalls++;
        if (loginCalls === 1) {
          return jsonResponse(401, { success: false, error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } });
        }
        await new Promise((r) => setTimeout(r, 20));
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "login-jwt", accessTokenExpiresAt: "2026-12-02T01:00:00.000Z", user: fakeUser },
        });
      }
      if (url.endsWith("/auth/logout")) {
        return jsonResponse(200, { success: true, data: { loggedOut: true } });
      }
      const dash = mockDashboardUrl(url);
      if (dash) return dash;
      throw new Error(`Unexpected: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/login");
    const submit = await screen.findByRole("button", { name: "Enter Guild Hall" });

    // Client-side validation error
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "bad-email" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    fireEvent.click(submit);
    expect(await screen.findByText("Enter a valid email address")).toBeTruthy();
    expect(loginCalls).toBe(0);

    // Server 401 error
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "aria@example.test" } });
    fireEvent.click(submit);
    expect((await screen.findByRole("alert")).textContent).toContain("Invalid email or password.");

    // Successful login + double-submit prevention
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(await screen.findByText("Welcome, Aria")).toBeTruthy();
    expect(loginCalls).toBe(2);
    expect(getAccessToken()).toBe("login-jwt");
    expect(store.get("habit_rpg_access_token")).toBeUndefined();

    // Logout clears state and returns to /login
    fireEvent.click(screen.getAllByRole("button", { name: "Sign Out" })[0]!);
    expect(await screen.findByRole("heading", { name: "Return to the Guild Hall" })).toBeTruthy();
    expect(getAccessToken()).toBeNull();
  });

  it("validates register form, checks password confirmation, and auto-signs in after registration", async () => {
    let registerBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(401, { success: false, error: { code: "INVALID_REFRESH_TOKEN", message: "Missing" } });
      }
      if (url.endsWith("/auth/register")) {
        registerBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonResponse(201, { success: true, data: { user: fakeUser } });
      }
      if (url.endsWith("/auth/login")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "reg-jwt", accessTokenExpiresAt: "2026-12-02T01:00:00.000Z", user: fakeUser },
        });
      }
      const dash = mockDashboardUrl(url);
      if (dash) return dash;
      throw new Error(`Unexpected: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAt("/register");
    await screen.findByRole("heading", { name: "Forge Your Adventurer" });

    fireEvent.change(screen.getByLabelText("Display Name"), { target: { value: "Aria" } });
    fireEvent.change(screen.getByLabelText("Character Name"), { target: { value: "Aria the Bold" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "aria@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StrongPass12" } });
    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "Mismatch12" } });
    fireEvent.click(screen.getByRole("button", { name: "Join the Guild" }));

    expect(await screen.findByText("Passwords do not match")).toBeTruthy();
    expect(registerBody).toBeNull();

    fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "StrongPass12" } });
    fireEvent.click(screen.getByRole("button", { name: "Join the Guild" }));

    expect(await screen.findByText("Welcome, Aria")).toBeTruthy();
    expect(registerBody).not.toBeNull();
    expect(registerBody!["confirmPassword"]).toBeUndefined();
    expect(getAccessToken()).toBe("reg-jwt");
  });
});
