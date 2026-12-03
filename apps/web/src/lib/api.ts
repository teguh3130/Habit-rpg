import {
  CLIENT_PLATFORM_HEADER,
  type AchievementDto,
  type ApiResponse,
  type ActivityStatisticsDto,
  type CharacterDto,
  type CompleteQuestResultDto,
  type CosmeticInventoryDto,
  type CosmeticItemDto,
  type CosmeticType,
  type CreateCustomQuestInput,
  type EquipCosmeticInput,
  type EquippedCosmeticsDto,
  type ExperienceGranularity,
  type ExperienceStatisticsDto,
  type Health,
  type ListQuestsQuery,
  type LoginInput,
  type OverviewStatisticsDto,
  type Paginated,
  type QuestDto,
  type QuestStatisticsDto,
  type RegisterInput,
  type SessionDto,
  type StreakSummaryDto,
  type UpdateCharacterInput,
  type UpdateProfileInput,
  type UpdateQuestInput,
  type UserDto,
} from "@habit-rpg/shared";

const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api/v1";

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

/** In-memory access token only; refresh token lives in an HttpOnly cookie on web. */
let accessToken: string | null = null;
let refreshInFlight: Promise<SessionDto | null> | null = null;
let onSessionExpired: (() => void) | null = null;
let onSessionRefreshed: ((session: SessionDto) => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthHooks(hooks: {
  onRefreshed?: ((session: SessionDto) => void) | null;
  onExpired?: (() => void) | null;
}) {
  onSessionRefreshed = hooks.onRefreshed ?? null;
  onSessionExpired = hooks.onExpired ?? null;
}

async function rawFetch<T>(path: string, init: RequestInit = {}): Promise<{ status: number; payload: ApiResponse<T> }> {
  const headers = new Headers(init.headers);
  headers.set(CLIENT_PLATFORM_HEADER, "web");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(res.status, "INVALID_RESPONSE", "Unexpected server response");
  }

  return { status: res.status, payload };
}

/**
 * Single-flight refresh: concurrent callers share one `POST /auth/refresh` request
 * so refresh-token rotation on the backend is never hit twice with the same cookie.
 */
export function refreshSessionSingleFlight(): Promise<SessionDto | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const headers = new Headers();
      headers.set(CLIENT_PLATFORM_HEADER, "web");
      headers.set("Content-Type", "application/json");

      const res = await fetch(`${BASE_URL}/auth/refresh`, {
        method: "POST",
        headers,
        body: "{}",
        credentials: "include",
      });

      let payload: ApiResponse<SessionDto> | null = null;
      try {
        payload = (await res.json()) as ApiResponse<SessionDto>;
      } catch {
        setAccessToken(null);
        onSessionExpired?.();
        return null;
      }

      if (!res.ok || !payload.success) {
        setAccessToken(null);
        onSessionExpired?.();
        return null;
      }

      setAccessToken(payload.data.accessToken);
      onSessionRefreshed?.(payload.data);
      return payload.data;
    } catch {
      setAccessToken(null);
      onSessionExpired?.();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  _retried = false,
): Promise<T> {
  const { status, payload } = await rawFetch<T>(path, init);

  // Retry once on 401 for non-/auth endpoints via single-flight refresh.
  if (status === 401 && !_retried && !path.startsWith("/auth/")) {
    const refreshed = await refreshSessionSingleFlight();
    if (refreshed) {
      return apiRequest<T>(path, init, true);
    }
  }

  if (status >= 400 || !payload.success) {
    const err = payload.success ? null : payload.error;
    throw new ApiClientError(
      status,
      err?.code ?? "REQUEST_FAILED",
      err?.message ?? `Request failed (${status})`,
      err?.details,
    );
  }

  return payload.data;
}

export const api = {
  getHealth: () => apiRequest<Health>("/health"),
  register: (body: RegisterInput) =>
    apiRequest<{ user: UserDto }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: LoginInput) =>
    apiRequest<SessionDto>("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  logout: () =>
    apiRequest<{ loggedOut: boolean }>("/auth/logout", {
      method: "POST",
      body: "{}",
    }),
  getMe: () => apiRequest<UserDto>("/users/me"),
  updateMe: (body: UpdateProfileInput) =>
    apiRequest<UserDto>("/users/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getCharacterMe: () => apiRequest<CharacterDto>("/characters/me"),
  updateCharacterMe: (body: UpdateCharacterInput) =>
    apiRequest<CharacterDto>("/characters/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getDailyQuests: () =>
    apiRequest<Paginated<QuestDto>>("/quests?status=active&questType=DAILY&pageSize=50"),
  getQuests: (params: Partial<ListQuestsQuery> = {}) => {
    const sp = new URLSearchParams();
    if (params.status) sp.set("status", params.status);
    if (params.questType) sp.set("questType", params.questType);
    if (params.category) sp.set("category", params.category);
    if (params.q) sp.set("q", params.q);
    if (params.page !== undefined) sp.set("page", String(params.page));
    if (params.pageSize !== undefined) sp.set("pageSize", String(params.pageSize));
    const qs = sp.toString();
    return apiRequest<Paginated<QuestDto>>(`/quests${qs ? `?${qs}` : ""}`);
  },
  getQuest: (questId: string) => apiRequest<QuestDto>(`/quests/${questId}`),
  createQuest: (body: CreateCustomQuestInput) =>
    apiRequest<QuestDto>("/quests", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateQuest: (questId: string, body: UpdateQuestInput) =>
    apiRequest<QuestDto>(`/quests/${questId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  archiveQuest: (questId: string) =>
    apiRequest<QuestDto>(`/quests/${questId}`, {
      method: "DELETE",
    }),
  completeQuest: (questId: string) =>
    apiRequest<CompleteQuestResultDto>(`/quests/${questId}/complete`, {
      method: "POST",
      body: "{}",
    }),
  getStreakMe: () => apiRequest<StreakSummaryDto>("/streaks/me"),
  getAchievements: () => apiRequest<{ items: AchievementDto[] }>("/achievements"),
  getMyAchievements: () => apiRequest<{ items: AchievementDto[] }>("/achievements/me"),
  getCosmetics: (itemType?: CosmeticType) =>
    apiRequest<{ items: CosmeticItemDto[] }>(
      itemType ? `/cosmetics?itemType=${itemType}` : "/cosmetics",
    ),
  getMyCosmetics: () => apiRequest<CosmeticInventoryDto>("/cosmetics/me"),
  equipCosmetic: (body: EquipCosmeticInput) =>
    apiRequest<{ equipped: EquippedCosmeticsDto }>("/cosmetics/equip", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getStatisticsOverview: () => apiRequest<OverviewStatisticsDto>("/statistics/overview"),
  getStatisticsQuests: (from: string, to: string) =>
    apiRequest<QuestStatisticsDto>(`/statistics/quests?from=${from}&to=${to}`),
  getStatisticsExperience: (
    from: string,
    to: string,
    granularity: ExperienceGranularity = "daily",
  ) =>
    apiRequest<ExperienceStatisticsDto>(
      `/statistics/experience?from=${from}&to=${to}&granularity=${granularity}`,
    ),
  getStatisticsActivity: (from: string, to: string) =>
    apiRequest<ActivityStatisticsDto>(`/statistics/activity?from=${from}&to=${to}`),
};
