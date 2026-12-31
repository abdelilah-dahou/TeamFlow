"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { toast } from "sonner";
import { apiErrorDetail, apiFetch, clearTokens, getToken, isTooMany, login as apiLogin, logoutSession } from "./api";
import type { User } from "./types";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<boolean>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  /** When to read the account: at once, or later when the server asked to wait. */
  const [check, setCheck] = useState({ afterSeconds: 0 });

  const refreshUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setLoading(false);
      return false;
    }
    try {
      const me = await apiFetch<User>("/auth/me/");
      setUser(me);
    } catch (err) {
      if (isTooMany(err)) {
        // The session is still good, so it is kept and tried again.
        toast.error(apiErrorDetail(err, ""));
        setCheck({ afterSeconds: err.retryAfter ?? 30 });
        return false;
      }
      setUser(null);
      clearTokens();
      setLoading(false);
      return false;
    }
    setLoading(false);
    return true;
  }, []);

  useEffect(() => {
    const refreshTimer = window.setTimeout(() => {
      void refreshUser();
    }, check.afterSeconds * 1000);

    return () => window.clearTimeout(refreshTimer);
  }, [refreshUser, check]);

  const login = useCallback(
    async (email: string, password: string) => {
      await apiLogin(email, password);
      await refreshUser();
    },
    [refreshUser]
  );

  const logout = useCallback(() => {
    const finish = () => {
      clearTokens();
      setUser(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("teamflow:logout"));
      }
    };
    void logoutSession().finally(finish);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
