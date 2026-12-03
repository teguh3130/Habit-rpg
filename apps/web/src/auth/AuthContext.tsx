import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { LoginInput, RegisterInput, UserDto } from "@habit-rpg/shared";
import {
  api,
  refreshSessionSingleFlight,
  setAccessToken,
  setAuthHooks,
} from "../lib/api";
import { useTheme } from "../theme/ThemeProvider";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  status: AuthStatus;
  user: UserDto | null;
  login: (input: LoginInput) => Promise<UserDto>;
  register: (input: RegisterInput) => Promise<UserDto>;
  logout: () => Promise<void>;
  updateUser: (nextUser: UserDto) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { syncFromProfile } = useTheme();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<UserDto | null>(null);

  useEffect(() => {
    setAuthHooks({
      onRefreshed: (session) => {
        setUser(session.user);
        setStatus("authenticated");
      },
      onExpired: () => {
        setAccessToken(null);
        setUser(null);
        setStatus("unauthenticated");
      },
    });
    return () => setAuthHooks({});
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      const session = await refreshSessionSingleFlight();
      if (!active) return;

      if (!session) {
        setUser(null);
        setStatus("unauthenticated");
        return;
      }

      try {
        const me = await api.getMe();
        if (!active) return;
        setUser(me);
        setStatus("authenticated");
        syncFromProfile(me.theme);
      } catch {
        if (!active) return;
        setAccessToken(null);
        setUser(null);
        setStatus("unauthenticated");
      }
    })();

    return () => {
      active = false;
    };
  }, [syncFromProfile]);

  const login = useCallback(
    async (input: LoginInput): Promise<UserDto> => {
      const session = await api.login(input);
      setAccessToken(session.accessToken);
      setUser(session.user);
      setStatus("authenticated");
      syncFromProfile(session.user.theme);
      return session.user;
    },
    [syncFromProfile],
  );

  const register = useCallback(
    async (input: RegisterInput): Promise<UserDto> => {
      await api.register(input);
      return login({ email: input.email, password: input.password });
    },
    [login],
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session regardless of network outcome.
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus("unauthenticated");
      queryClient.clear();
    }
  }, [queryClient]);

  const updateUser = useCallback(
    (nextUser: UserDto) => {
      setUser(nextUser);
      syncFromProfile(nextUser.theme);
    },
    [syncFromProfile],
  );

  const value = useMemo(
    () => ({ status, user, login, register, logout, updateUser }),
    [status, user, login, register, logout, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
