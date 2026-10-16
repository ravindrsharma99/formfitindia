import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import type {
  RegisterResponse,
  ResendVerificationResponse,
  TokenResponse,
  User,
} from "../types/auth";
import { apiJson } from "../utils/api";
import { getToken, setToken } from "../utils/authStorage";
import { AuthContext, type AuthContextValue } from "./authContextValue";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiJson<User>("/api/v1/auth/me", { auth: true });
      setUser(me);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyToken = useCallback((token: TokenResponse) => {
    setToken(token.access_token);
    setUser(token.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiJson<TokenResponse>("/api/v1/auth/login", {
        method: "POST",
        body: { email, password },
      });
      applyToken(res);
    },
    [applyToken],
  );

  const register = useCallback(
    async (email: string, password: string, displayName?: string) => {
      const res = await apiJson<RegisterResponse>("/api/v1/auth/register", {
        method: "POST",
        body: { email, password, display_name: displayName || null },
      });
      applyToken(res);
      return res;
    },
    [applyToken],
  );

  const resendVerification = useCallback(
    // An unconfirmed user cannot sign in, so this also accepts the address they
    // registered with and works without a session.
    (email?: string) =>
      apiJson<ResendVerificationResponse>("/api/v1/auth/resend-verification", {
        method: "POST",
        auth: true,
        body: email ? { email } : undefined,
      }),
    [],
  );

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const updateProfile = useCallback(
    async (patch: { display_name?: string | null; save_history?: boolean }) => {
      await apiJson<User>("/api/v1/auth/me", {
        method: "PATCH",
        auth: true,
        body: patch,
      });
      await refresh();
    },
    [refresh],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await apiJson<{ message: string }>("/api/v1/auth/change-password", {
        method: "POST",
        auth: true,
        body: { current_password: currentPassword, new_password: newPassword },
      });
    },
    [],
  );

  const setSaveHistory = useCallback(
    (enabled: boolean) => updateProfile({ save_history: enabled }),
    [updateProfile],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      resendVerification,
      logout,
      setSaveHistory,
      updateProfile,
      changePassword,
      refresh,
    }),
    [
      user,
      loading,
      login,
      register,
      resendVerification,
      logout,
      setSaveHistory,
      updateProfile,
      changePassword,
      refresh,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
