import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, API_BASE_URL, ApiError, setUnauthorizedHandler } from "@/lib/api";
import { dropPush } from "@/lib/push";
import { queryClient } from "@/lib/queryClient";
import { getToken, setToken } from "@/lib/session";
import type { AuthUser, LoginResponse, SignupBody } from "./types";

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  /** The saved session could not be checked (no connection, or the server
   *  restarting): the token is kept and the guards offer a retry. */
  restoreError: unknown;
  retryRestore: () => void;
  login: (email: string, password: string) => Promise<void>;
  /** Creates a student account and signs it in (same response as login). */
  signup: (body: SignupBody) => Promise<AuthUser>;
  /** Signs out: push unsubscribe, server-side token revoke, then local drop. */
  logout: () => Promise<void>;
  /** Re-reads /auth/me (roles / permissions changed); keeps the session on failure. */
  refreshMe: () => Promise<void>;
  /** Patch the signed-in user in place (e.g. after a new profile picture). */
  updateUser: (patch: Partial<AuthUser>) => void;
  hasPermission: (code: string) => boolean;
  hasRole: (role: string) => boolean;
  isAdmin: boolean;
};

const AuthContext = createContext<AuthState | null>(null);

/** Tells the server to revoke this token. Sent with the leaving token directly
 *  (not through the shared client, so its 401 handling never fires here) and
 *  bounded, so a dead line never holds up signing out. */
async function revokeToken(token: string): Promise<void> {
  if (!navigator.onLine) return;
  await Promise.race([
    fetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }).catch(() => {}),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  // Start loading only if a token exists to validate; otherwise render at once.
  const [loading, setLoading] = useState<boolean>(() => getToken() != null);
  const [restoreError, setRestoreError] = useState<unknown>(null);
  const [restoreTry, setRestoreTry] = useState(0);

  const logout = useCallback(async () => {
    const token = getToken();
    // Order matters: the push unsubscribe and the revoke both need the token,
    // so this device stops getting the account's notifications first, then
    // the server revokes the token, and only then is it dropped here.
    // Bounded: a slow unsubscribe finishes in the background (it holds its own copy of the token).
    await Promise.race([dropPush(token), new Promise((r) => setTimeout(r, 4000))]);
    if (token) await revokeToken(token);
    // Signed in again meanwhile (another tab/account): leave that session be.
    if (getToken() !== token) return;
    setToken(null);
    setUser(null);
    setRestoreError(null);
    // Drop every cached query so the next account never sees stale data.
    queryClient.clear();
  }, []);

  // A genuine 401 anywhere drops the session (and its cached data).
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void dropPush(null);
      setUser(null);
      setRestoreError(null);
      queryClient.clear();
    });
  }, []);

  // Restore the session from a persisted token on launch.
  useEffect(() => {
    if (getToken() == null) return;
    let cancelled = false;
    api
      .get<AuthUser>("/auth/me")
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch((e) => {
        if (cancelled) return;
        // Only the server saying the session or the account is gone ends it.
        // A weak line or a server restarting keeps the token for a retry.
        if (e instanceof ApiError && (e.status === 401 || e.status === 404)) void logout();
        else setRestoreError(e);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [logout, restoreTry]);

  const retryRestore = useCallback(() => {
    setRestoreError(null);
    if (getToken() == null) return;
    setLoading(true);
    setRestoreTry((n) => n + 1);
  }, []);

  // The line coming back tries again on its own.
  useEffect(() => {
    if (!restoreError) return;
    window.addEventListener("online", retryRestore);
    return () => window.removeEventListener("online", retryRestore);
  }, [restoreError, retryRestore]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<LoginResponse>("/auth/login", { email, password });
    setToken(res.token);
    setUser(res.user);
    setRestoreError(null);
  }, []);

  const signup = useCallback(async (body: SignupBody) => {
    const res = await api.post<LoginResponse>("/auth/signup", body);
    setToken(res.token);
    setUser(res.user);
    setRestoreError(null);
    return res.user;
  }, []);

  const refreshMe = useCallback(async () => {
    if (getToken() == null) return;
    try {
      setUser(await api.get<AuthUser>("/auth/me"));
    } catch {
      /* keep the current session; a 401 is handled by the shared client */
    }
  }, []);

  const updateUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((u) => (u ? { ...u, ...patch } : u));
  }, []);

  const value = useMemo<AuthState>(() => {
    const perms = new Set(user?.permissions ?? []);
    const roles = new Set(user?.roles ?? []);
    return {
      user,
      loading,
      restoreError,
      retryRestore,
      login,
      signup,
      logout,
      refreshMe,
      updateUser,
      hasPermission: (code) => perms.has(code),
      hasRole: (role) => roles.has(role),
      // Staff = any non-student role (custom roles included) or any permission.
      isAdmin: [...roles].some((r) => r !== "STUDENT") || perms.size > 0,
    };
  }, [user, loading, restoreError, retryRestore, login, signup, logout, refreshMe, updateUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
