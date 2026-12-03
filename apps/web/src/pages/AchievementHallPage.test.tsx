import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AchievementDto } from "@habit-rpg/shared";
import App from "../App";
import { setAccessToken } from "../lib/api";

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
    nextLevelXp: 200,
    progressToNextLevel: 0.1,
  },
  createdAt: "2026-12-02T00:00:00.000Z",
};

function renderAchievementsPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/achievements"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7E Achievement Hall", () => {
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

  it("handles loading, error + retry, and empty state", async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-a1", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) return jsonResponse(200, { success: true, data: baseUser });
      if (url.endsWith("/achievements")) {
        calls++;
        if (calls === 1) {
          return jsonResponse(500, { success: false, error: { code: "SERVER_ERROR", message: "Hall unavailable" } });
        }
        return jsonResponse(200, { success: true, data: { items: [] } });
      }
      if (url.endsWith("/achievements/me")) {
        return jsonResponse(200, { success: true, data: { items: [] } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAchievementsPage();

    expect(await screen.findByText("Consulting the Hall of Honors…")).toBeTruthy();
    expect(await screen.findByText("Could not load achievements.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No achievements available yet")).toBeTruthy();
  });

  it("renders unlocked, in-progress, and locked achievements with progress and filters", async () => {
    const items: AchievementDto[] = [
      {
        id: "a1",
        code: "first_step",
        name: "First Step",
        description: "Complete your first quest.",
        icon: "sword",
        conditionType: "TOTAL_QUESTS_COMPLETED",
        conditionValue: 1,
        conditionCategory: null,
        unlocked: true,
        unlockedAt: "2026-12-01T10:00:00.000Z",
        progress: { current: 1, target: 1 },
      },
      {
        id: "a2",
        code: "consistent_soul",
        name: "Consistent Soul",
        description: "Maintain a 7-day streak.",
        icon: "flame",
        conditionType: "STREAK_DAYS",
        conditionValue: 7,
        conditionCategory: null,
        unlocked: false,
        unlockedAt: null,
        progress: { current: 4, target: 7 },
      },
      {
        id: "a3",
        code: "knowledge_seeker",
        name: "Knowledge Seeker",
        description: "Complete 10 Learning quests.",
        icon: "book",
        conditionType: "CATEGORY_QUESTS_COMPLETED",
        conditionValue: 10,
        conditionCategory: "LEARNING",
        unlocked: false,
        unlockedAt: null,
        progress: { current: 0, target: 10 },
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-a2", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) return jsonResponse(200, { success: true, data: baseUser });
      if (url.endsWith("/achievements")) return jsonResponse(200, { success: true, data: { items } });
      if (url.endsWith("/achievements/me")) {
        return jsonResponse(200, { success: true, data: { items: [items[0]!] } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderAchievementsPage();

    expect(await screen.findByText("First Step")).toBeTruthy();
    expect(screen.getByText("Consistent Soul")).toBeTruthy();
    expect(screen.getByText("Knowledge Seeker")).toBeTruthy();
    expect(screen.getByText("1 / 3 Unlocked")).toBeTruthy();
    expect(screen.getByText("4 / 7")).toBeTruthy();
    expect(screen.getByText(/Earned on Dec 1, 2026/i)).toBeTruthy();

    // Filter to Unlocked only
    fireEvent.click(screen.getByRole("button", { name: "Unlocked (1)" }));
    expect(screen.getByText("First Step")).toBeTruthy();
    expect(screen.queryByText("Consistent Soul")).toBeNull();
    expect(screen.queryByText("Knowledge Seeker")).toBeNull();
  });
});
