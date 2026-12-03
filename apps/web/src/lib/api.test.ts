import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiRequest,
  getAccessToken,
  setAccessToken,
  setAuthHooks,
} from "./api";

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
  theme: "dark-fantasy",
  character: null,
  createdAt: "2026-12-02T00:00:00.000Z",
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("apiClient single-flight refresh", () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", memoryStorage);
    vi.stubGlobal("sessionStorage", memoryStorage);
    setAccessToken(null);
    setAuthHooks({});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("refreshes once across concurrent 401 requests and retries each once", async () => {
    setAccessToken("expired-token");
    let refreshCalls = 0;
    let meCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get("x-client-platform")).toBe("web");
      expect(init?.credentials).toBe("include");

      if (url.endsWith("/auth/refresh")) {
        refreshCalls++;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse(200, {
          success: true,
          data: {
            accessToken: "fresh-token",
            accessTokenExpiresAt: "2026-12-02T01:00:00.000Z",
            user: fakeUser,
          },
        });
      }

      if (url.endsWith("/users/me") || url.endsWith("/quests")) {
        meCalls++;
        if (headers.get("authorization") === "Bearer expired-token") {
          return jsonResponse(401, {
            success: false,
            error: { code: "INVALID_ACCESS_TOKEN", message: "Expired" },
          });
        }
        expect(headers.get("authorization")).toBe("Bearer fresh-token");
        return jsonResponse(200, { success: true, data: { ok: url } });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    const [a, b] = await Promise.all([
      apiRequest<{ ok: string }>("/users/me"),
      apiRequest<{ ok: string }>("/quests"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(4); // 2 initial 401s + 2 single retries
    expect(a.ok).toContain("/users/me");
    expect(b.ok).toContain("/quests");
    expect(getAccessToken()).toBe("fresh-token");
    expect(store.size).toBe(0); // never stored in localStorage/sessionStorage
  });

  it("clears token and triggers onExpired when refresh fails without infinite retry", async () => {
    setAccessToken("expired-token");
    const onExpired = vi.fn();
    setAuthHooks({ onExpired });

    let refreshCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/refresh")) {
        refreshCalls++;
        return jsonResponse(401, {
          success: false,
          error: { code: "INVALID_REFRESH_TOKEN", message: "Expired" },
        });
      }
      return jsonResponse(401, {
        success: false,
        error: { code: "INVALID_ACCESS_TOKEN", message: "Expired" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/users/me")).rejects.toMatchObject({ status: 401 });
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBeNull();
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("never triggers refresh on /auth/* 401 errors", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(401, {
        success: false,
        error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      apiRequest("/auth/login", { method: "POST", body: "{}" }),
    ).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
