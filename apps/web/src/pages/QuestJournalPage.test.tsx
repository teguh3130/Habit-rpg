import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuestDto } from "@habit-rpg/shared";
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
    nextLevelXp: 150,
    progressToNextLevel: 20 / 150,
  },
  createdAt: "2026-12-02T00:00:00.000Z",
};

function renderQuestsPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/quests"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7D Quest Journal & Quest Management", () => {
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

  it("handles loading, error + retry, empty state, and type/status filters", async () => {
    let listCalls = 0;
    const requestedUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) {
        return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      }
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-q1", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: baseUser });
      }
      if (url.includes("/quests?")) {
        requestedUrls.push(url);
        listCalls++;
        if (listCalls === 1) {
          return jsonResponse(500, { success: false, error: { code: "SERVER_ERROR", message: "Journal down" } });
        }
        return jsonResponse(200, {
          success: true,
          data: { items: [], page: 1, pageSize: 10, total: 0, totalPages: 0 },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuestsPage();

    expect(await screen.findByText("Opening your Quest Journal…")).toBeTruthy();
    expect(await screen.findByText("Could not load your Quest Journal.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No quests match your current filter")).toBeTruthy();

    // Filter by Weekly and Archived
    fireEvent.click(screen.getByRole("button", { name: "Weekly" }));
    fireEvent.click(screen.getByRole("button", { name: "Archived" }));

    expect(await screen.findByText("No archived quests found")).toBeTruthy();
    expect(requestedUrls.some((u) => u.includes("questType=WEEKLY"))).toBe(true);
    expect(requestedUrls.some((u) => u.includes("status=archived"))).toBe(true);
  });

  it("validates, creates (with double-submit prevention & server error), edits with history lock, and archives a quest", async () => {
    let createCalls = 0;
    let patchBody: Record<string, unknown> | null = null;
    let archiveCalls = 0;

    const questsDb: QuestDto[] = [
      {
        id: "q-hist",
        templateId: null,
        isBuiltIn: false,
        title: "Read Lore",
        description: "20 pages",
        category: "READING",
        questType: "DAILY",
        xpReward: 30,
        schedule: { daysOfWeek: [1, 3, 5] },
        isActive: true,
        archivedAt: null,
        completionCount: 2,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/health")) {
        return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      }
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-q2", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: baseUser });
      }
      if (url.includes("/quests?") && method === "GET") {
        const isArchived = url.includes("status=archived");
        const items = questsDb.filter((q) => (isArchived ? q.archivedAt !== null : q.archivedAt === null));
        return jsonResponse(200, {
          success: true,
          data: { items, page: 1, pageSize: 10, total: items.length, totalPages: 1 },
        });
      }
      if (url.endsWith("/quests") && method === "POST") {
        createCalls++;
        if (createCalls === 1) {
          return jsonResponse(400, { success: false, error: { code: "VALIDATION_ERROR", message: "Rejected by guild" } });
        }
        await new Promise((r) => setTimeout(r, 20));
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        const created = {
          id: "q-new",
          templateId: null,
          isBuiltIn: false,
          title: String(body.title),
          description: String(body.description ?? ""),
          category: String(body.category),
          questType: String(body.questType),
          xpReward: Number(body.xpReward),
          schedule: (body.schedule as Record<string, unknown> | undefined) ?? null,
          isActive: true,
          archivedAt: null,
          completionCount: 0,
          createdAt: "2026-12-03T00:00:00.000Z",
          updatedAt: "2026-12-03T00:00:00.000Z",
        };
        questsDb.unshift(created as (typeof questsDb)[number]);
        return jsonResponse(201, { success: true, data: created });
      }
      if (url.endsWith("/quests/q-hist") && method === "PATCH") {
        patchBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        questsDb[questsDb.length - 1]!.title = String(patchBody.title);
        return jsonResponse(200, { success: true, data: questsDb[questsDb.length - 1] });
      }
      if (url.endsWith("/quests/q-new") && method === "DELETE") {
        archiveCalls++;
        const target = questsDb.find((q) => q.id === "q-new")!;
        target.archivedAt = "2026-12-03T02:00:00.000Z";
        target.isActive = false;
        return jsonResponse(200, { success: true, data: target });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuestsPage();

    expect(await screen.findByText("Read Lore")).toBeTruthy();

    // Open Create form
    fireEvent.click(screen.getByRole("button", { name: "+ New Quest" }));

    // Client validation: empty title & out-of-range XP
    fireEvent.change(screen.getByLabelText(/XP Reward/i), { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Quest" }));
    expect(await screen.findByText("Quest title is required.")).toBeTruthy();
    expect(screen.getByText(/XP reward must be an integer between 1 and 500/i)).toBeTruthy();
    expect(createCalls).toBe(0);

    // Server error on first submit
    fireEvent.change(screen.getByLabelText("Quest Title"), { target: { value: "Morning Sketch" } });
    fireEvent.change(screen.getByLabelText(/XP Reward/i), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Quest" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Rejected by guild");

    // Successful create + double-submit prevention
    const submitBtn = screen.getByRole("button", { name: "Create Quest" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/Recorded new quest "Morning Sketch" \(\+45 XP\)\./i)).toBeTruthy();
    expect(createCalls).toBe(2);

    // Edit quest with history: category & questType locked and omitted from PATCH
    const editButtons = screen.getAllByRole("button", { name: "Edit" });
    fireEvent.click(editButtons[1]!); // Read Lore
    expect(await screen.findByText(/Quest type and category are locked/i)).toBeTruthy();
    expect((screen.getByLabelText(/Quest Type/i, { selector: "select" }) as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Category/i) as HTMLSelectElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Quest Title"), { target: { value: "Read Ancient Lore" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByText(/Updated quest "Read Ancient Lore"\./i)).toBeTruthy();
    expect(patchBody).not.toBeNull();
    expect(patchBody!["questType"]).toBeUndefined();
    expect(patchBody!["category"]).toBeUndefined();

    // Archive Morning Sketch with confirmation
    const archiveButtons = screen.getAllByRole("button", { name: "Archive" });
    fireEvent.click(archiveButtons[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm Archive" }));
    expect(await screen.findByText(/Archived "Morning Sketch"\./i)).toBeTruthy();
    expect(archiveCalls).toBe(1);
    await waitFor(() => {
      expect(screen.queryByText("Morning Sketch")).toBeNull();
    });
  });

  it("completes quests, prevents double submission, and handles 409 QUEST_ALREADY_COMPLETED", async () => {
    let completeCalls = 0;

    const questItem = {
      id: "q-comp",
      templateId: null,
      isBuiltIn: false,
      title: "Focus Sprint",
      description: "45 min deep work",
      category: "PRODUCTIVITY",
      questType: "DAILY",
      xpReward: 50,
      schedule: null,
      isActive: true,
      archivedAt: null,
      completionCount: 0,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/health")) {
        return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      }
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-q3", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) {
        return jsonResponse(200, { success: true, data: baseUser });
      }
      if (url.includes("/quests?") && method === "GET") {
        return jsonResponse(200, {
          success: true,
          data: {
            items: [
              questItem,
              {
                ...questItem,
                id: "q-dup",
                title: "Already Done Quest",
              },
            ],
            page: 1,
            pageSize: 10,
            total: 2,
            totalPages: 1,
          },
        });
      }
      if (url.endsWith("/quests/q-comp/complete")) {
        completeCalls++;
        await new Promise((r) => setTimeout(r, 20));
        questItem.completionCount = 1;
        return jsonResponse(200, {
          success: true,
          data: {
            quest: questItem,
            completion: {
              id: "c1",
              questId: "q-comp",
              periodKey: "2026-12-03",
              localDate: "2026-12-03",
              completedAt: "2026-12-03T08:00:00.000Z",
              xpAwarded: 50,
            },
            xp: {
              awarded: 50,
              totalXp: 170,
              level: 3,
              previousLevel: 2,
              leveledUp: true,
              currentLevelXp: 20,
              nextLevelXp: 150,
              progressToNextLevel: 20 / 150,
            },
            unlockedAchievements: [{ id: "a1", key: "first", name: "First Step", description: "Done" }],
          },
        });
      }
      if (url.endsWith("/quests/q-dup/complete")) {
        return jsonResponse(409, {
          success: false,
          error: { code: "QUEST_ALREADY_COMPLETED", message: "Already completed" },
        });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuestsPage();

    const completeButtons = await screen.findAllByRole("button", { name: "Complete" });
    fireEvent.click(completeButtons[0]!);
    fireEvent.click(completeButtons[0]!);

    expect(
      await screen.findByText(/Completed "Focus Sprint" for \+50 XP\. Level Up! Reached Level 3\. Unlocked 1 achievement!/i),
    ).toBeTruthy();
    expect(completeCalls).toBe(1);

    // 409 QUEST_ALREADY_COMPLETED handling
    const dupBtn = screen.getByRole("button", { name: "Complete" });
    fireEvent.click(dupBtn);
    expect(
      await screen.findByText(/"Already Done Quest" has already been completed for this period\./i),
    ).toBeTruthy();
  });
});
