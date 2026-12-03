import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CosmeticItemDto, EquippedCosmeticsDto } from "@habit-rpg/shared";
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

function renderCharacterPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/character"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7E Character Folio & Cosmetic Inventory", () => {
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

  it("shows loading and error + retry states for character and cosmetics", async () => {
    let charCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-c1", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) return jsonResponse(200, { success: true, data: baseUser });
      if (url.endsWith("/characters/me")) {
        charCalls++;
        if (charCalls === 1) {
          return jsonResponse(500, { success: false, error: { code: "SERVER_ERROR", message: "Character down" } });
        }
        return jsonResponse(200, { success: true, data: baseUser.character });
      }
      if (url.endsWith("/cosmetics")) return jsonResponse(200, { success: true, data: { items: [] } });
      if (url.endsWith("/cosmetics/me")) {
        return jsonResponse(200, {
          success: true,
          data: { equipped: { avatarId: null, frameId: null, titleId: null, badgeId: null, decorationId: null }, items: [] },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderCharacterPage();
    expect(await screen.findByText("Unrolling character folio…")).toBeTruthy();
    expect(await screen.findByText("Could not load character folio.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Level 2")).toBeTruthy();
    expect(screen.getByText("20 / 200 XP")).toBeTruthy();
  });

  it("renders inventory (locked/unlocked), equips & unequips with double-submit prevention, handles errors, and invalidates queries", async () => {
    let equipped: EquippedCosmeticsDto = {
      avatarId: "avatar_wanderer",
      frameId: null,
      titleId: "title_novice",
      badgeId: null,
      decorationId: null,
    };
    let equipCalls = 0;

    const allItems: CosmeticItemDto[] = [
      {
        id: "cos-1",
        code: "avatar_wanderer",
        name: "Wanderer Cloak",
        description: "Starting traveler attire",
        itemType: "AVATAR",
        assetPath: "/assets/wanderer.png",
        requiredLevel: 1,
        unlocked: true,
        unlockedAt: "2026-12-01T00:00:00.000Z",
        equipped: true,
      },
      {
        id: "cos-2",
        code: "frame_bronze",
        name: "Bronze Border",
        description: "Forged for rising adventurers",
        itemType: "PROFILE_FRAME",
        assetPath: "/assets/frame-bronze.png",
        requiredLevel: 2,
        unlocked: true,
        unlockedAt: "2026-12-02T00:00:00.000Z",
        equipped: false,
      },
      {
        id: "cos-3",
        code: "title_novice",
        name: "Novice Adventurer",
        description: "First rank of the guild",
        itemType: "TITLE",
        assetPath: "/assets/title-novice.png",
        requiredLevel: 1,
        unlocked: true,
        unlockedAt: "2026-12-01T00:00:00.000Z",
        equipped: true,
      },
      {
        id: "cos-4",
        code: "badge_master",
        name: "Grandmaster Crest",
        description: "Unlocked at Level 10",
        itemType: "BADGE",
        assetPath: "/assets/badge-master.png",
        requiredLevel: 10,
        unlocked: false,
        unlockedAt: null,
        equipped: false,
      },
    ];

    const syncItems = () =>
      allItems.map((it) => ({
        ...it,
        equipped:
          it.code === equipped.avatarId ||
          it.code === equipped.frameId ||
          it.code === equipped.titleId ||
          it.code === equipped.badgeId ||
          it.code === equipped.decorationId,
      }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-c2", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) return jsonResponse(200, { success: true, data: baseUser });
      if (url.endsWith("/characters/me") && method === "GET") {
        return jsonResponse(200, { success: true, data: { ...baseUser.character, ...equipped } });
      }
      if (url.endsWith("/cosmetics")) {
        return jsonResponse(200, { success: true, data: { items: syncItems() } });
      }
      if (url.endsWith("/cosmetics/me")) {
        const items = syncItems().filter((i) => i.unlocked);
        return jsonResponse(200, { success: true, data: { equipped, items } });
      }
      if (url.endsWith("/cosmetics/equip") && method === "PATCH") {
        equipCalls++;
        const body = JSON.parse(String(init?.body)) as { slot: string; code: string | null };
        if (equipCalls === 1) {
          return jsonResponse(403, {
            success: false,
            error: { code: "COSMETIC_LOCKED", message: "This cosmetic unlocks at level 10" },
          });
        }
        await new Promise((r) => setTimeout(r, 20));
        if (body.slot === "frame") equipped = { ...equipped, frameId: body.code };
        if (body.slot === "avatar") equipped = { ...equipped, avatarId: body.code };
        return jsonResponse(200, { success: true, data: { equipped } });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderCharacterPage();

    expect(await screen.findByText("Bronze Border")).toBeTruthy();
    expect(screen.getByText("Grandmaster Crest")).toBeTruthy();
    expect(screen.getByText("Unlocks at Level 10")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Locked" }) as HTMLButtonElement).disabled).toBe(true);

    // Equip failure error banner
    const equipBtn = screen.getByRole("button", { name: "Equip" });
    fireEvent.click(equipBtn);
    expect((await screen.findByRole("alert")).textContent).toContain("This cosmetic unlocks at level 10");

    // Equip success + double-submit prevention + query invalidation
    fireEvent.click(equipBtn);
    fireEvent.click(equipBtn);
    expect(await screen.findByText(/Equipped cosmetic in frame slot\./i)).toBeTruthy();
    expect(equipCalls).toBe(2);

    await waitFor(() => {
      expect(screen.getAllByText("Bronze Border").length).toBeGreaterThanOrEqual(2);
    });

    // Unequip from slot summary
    const unequipButtons = screen.getAllByRole("button", { name: "Unequip" });
    fireEvent.click(unequipButtons[0]!);
    expect(await screen.findByText(/Unequipped/i)).toBeTruthy();
  });
});
