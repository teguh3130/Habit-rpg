import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { getAccessToken, setAccessToken } from "../lib/api";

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
    totalXp: 120,
    level: 2,
    currentLevelXp: 20,
    nextLevelXp: 200,
    progressToNextLevel: 0.1,
  },
  createdAt: "2026-12-01T00:00:00.000Z",
};

function renderSettingsPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/settings"]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Phase 7G Settings & Profile Sync", () => {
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

  it("handles loading, error + retry, and loads profile fields", async () => {
    let meCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-set1", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: baseUser },
        });
      }
      if (url.endsWith("/users/me")) {
        meCalls++;
        if (meCalls === 2) {
          return jsonResponse(500, { success: false, error: { code: "SERVER_ERROR", message: "Profile down" } });
        }
        return jsonResponse(200, { success: true, data: baseUser });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderSettingsPage();

    expect(await screen.findByText("Could not load your profile settings.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect((await screen.findByLabelText("Display Name") as HTMLInputElement).value).toBe("Aria");
    expect((screen.getByLabelText("Account Email") as HTMLInputElement).value).toBe("aria@example.test");
    expect((screen.getByLabelText(/Daily Quest Target/i) as HTMLInputElement).value).toBe("3");
    expect((screen.getByLabelText("IANA Timezone") as HTMLInputElement).value).toBe("UTC");
  });

  it("validates inputs, prevents double submit, syncs theme/timezone/profile, and supports logout confirmation", async () => {
    let patchCalls = 0;
    let patchBody: Record<string, unknown> | null = null;
    let currentProfile = { ...baseUser };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/health")) return jsonResponse(200, { success: true, data: { status: "ok", service: "api", time: "" } });
      if (url.endsWith("/auth/refresh")) {
        return jsonResponse(200, {
          success: true,
          data: { accessToken: "jwt-set2", accessTokenExpiresAt: "2026-12-03T01:00:00.000Z", user: currentProfile },
        });
      }
      if (url.endsWith("/users/me") && method === "GET") {
        return jsonResponse(200, { success: true, data: currentProfile });
      }
      if (url.endsWith("/users/me") && method === "PATCH") {
        patchCalls++;
        await new Promise((r) => setTimeout(r, 20));
        patchBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        currentProfile = {
          ...currentProfile,
          displayName: String(patchBody.displayName ?? currentProfile.displayName),
          dailyStreakTarget: Number(patchBody.dailyStreakTarget ?? currentProfile.dailyStreakTarget),
          timezone: String(patchBody.timezone ?? currentProfile.timezone),
          theme: (patchBody.theme as typeof currentProfile.theme) ?? currentProfile.theme,
        };
        return jsonResponse(200, { success: true, data: currentProfile });
      }
      if (url.endsWith("/auth/logout")) {
        return jsonResponse(200, { success: true, data: { loggedOut: true } });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderSettingsPage();

    const nameInput = await screen.findByLabelText("Display Name");
    const targetInput = screen.getByLabelText(/Daily Quest Target/i);
    const tzInput = screen.getByLabelText("IANA Timezone");
    const saveBtn = screen.getByRole("button", { name: "Save Settings" });

    // Validation errors: short display name, out-of-range target (25), offset instead of IANA timezone
    fireEvent.change(nameInput, { target: { value: "A" } });
    fireEvent.change(targetInput, { target: { value: "25" } });
    fireEvent.change(tzInput, { target: { value: "+07:00" } });
    fireEvent.click(saveBtn);

    expect(await screen.findByText("Display name must be between 2 and 40 characters.")).toBeTruthy();
    expect(screen.getByText(/Daily quest target must be an integer between 1 and 20/i)).toBeTruthy();
    expect(screen.getByText(/Enter a valid IANA timezone/i)).toBeTruthy();
    expect(patchCalls).toBe(0);

    // Valid values + theme switch to Light Fantasy + double-submit prevention
    fireEvent.change(nameInput, { target: { value: "Aria Stormborn" } });
    fireEvent.change(targetInput, { target: { value: "5" } });
    fireEvent.change(tzInput, { target: { value: "Asia/Jakarta" } });
    fireEvent.click(screen.getByRole("radio", { name: /Light Fantasy/i }));
    expect(document.documentElement.dataset.theme).toBe("light-fantasy");

    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(await screen.findByText("Settings saved to your Guild Profile.")).toBeTruthy();
    expect(patchCalls).toBe(1);
    expect(patchBody).toEqual({
      displayName: "Aria Stormborn",
      dailyStreakTarget: 5,
      timezone: "Asia/Jakarta",
      theme: "light-fantasy",
    });
    expect(store.get("habit_rpg_theme")).toBe("light-fantasy");

    // Logout confirmation in Account & Security
    const signOutButtons = screen.getAllByRole("button", { name: "Sign Out" });
    fireEvent.click(signOutButtons[signOutButtons.length - 1]!);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm Sign Out" }));

    expect(await screen.findByRole("heading", { name: "Return to the Guild Hall" })).toBeTruthy();
    expect(getAccessToken()).toBeNull();
  });
});
