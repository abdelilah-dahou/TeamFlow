"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth as useClerkAuth, useClerk } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiError, apiErrorDetail, clearTokens, clerkPersonOfSession, loginWithClerkSession, logoutSession } from "@/lib/api";
import { useAuth as useTeamflowAuth } from "@/lib/auth";
import { clerkStep, leadsIn } from "@/lib/clerk-step";
import { forgetInvitation } from "@/lib/registration";

interface ClerkSyncState {
  isSyncing: boolean;
}

const ClerkSyncContext = createContext<ClerkSyncState>({ isSyncing: false });

export function useClerkSync() {
  return useContext(ClerkSyncContext);
}

const CLERK_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

/** Kept in the browser, so a reload or another tab between the two sign-outs does not sign the person in again. */
const LEAVING = "teamflow_clerk_leaving";
const LEAVING_CHANGED = "teamflow:clerk-leaving";

const isLeaving = () => localStorage.getItem(LEAVING) !== null;

function setLeaving(leaving: boolean) {
  if (leaving) localStorage.setItem(LEAVING, "1");
  else localStorage.removeItem(LEAVING);
  window.dispatchEvent(new Event(LEAVING_CHANGED));
}

function onLeavingChanged(changed: () => void) {
  const events = [LEAVING_CHANGED, "storage"];
  events.forEach((name) => window.addEventListener(name, changed));
  return () => events.forEach((name) => window.removeEventListener(name, changed));
}

/** TeamFlow knows this person and says no; another try with the same Clerk account would not help. */
const isRefusal = (err: unknown) => err instanceof ApiError && (err.status === 401 || err.status === 403);

function ClerkAuthSyncBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, getToken, sessionId, userId } = useClerkAuth();
  const { signOut } = useClerk();
  const { user, refreshUser, loading } = useTeamflowAuth();
  const router = useRouter();
  const pathname = usePathname();
  const leaving = useSyncExternalStore(onLeavingChanged, isLeaving, () => false);
  const personOfSession = useSyncExternalStore(onLeavingChanged, clerkPersonOfSession, () => null);
  const otherPerson = Boolean(userId && personOfSession && personOfSession !== userId);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failedAt, setFailedAt] = useState("");

  const step = clerkStep({
    clerkLoaded: isLoaded,
    clerkSignedIn: Boolean(isSignedIn),
    leaving,
    teamflowLoading: loading,
    hasTeamflowUser: Boolean(user),
    otherPerson,
    failedHere: failedAt === `${sessionId} ${pathname}`,
  });

  useEffect(() => {
    const leave = () => setLeaving(true);
    window.addEventListener("teamflow:logout", leave);
    return () => window.removeEventListener("teamflow:logout", leave);
  }, []);

  useEffect(() => {
    if (isLoaded && !isSignedIn && leaving) setLeaving(false);
  }, [isLoaded, isSignedIn, leaving]);

  const exchange = useCallback(async () => {
    try {
      if (otherPerson) {
        await logoutSession();
        clearTokens();
      }
      // The server verifies this signed token; profile fields are never sent.
      const token = await getToken();
      if (!token || !userId) throw new Error("Clerk gave no session token");
      await loginWithClerkSession({ token, person: userId });
      if (!otherPerson && !(await refreshUser())) throw new Error("The new session could not be read");
      forgetInvitation();
      // A new page, so that nothing of the person before stays on the screen or in memory.
      if (otherPerson) return window.location.replace("/dashboard");
      toast.success("Signed in");
      if (leadsIn(window.location.pathname)) router.replace("/dashboard");
    } catch (err) {
      if (otherPerson) await refreshUser();
      toast.error(apiErrorDetail(err, "Signing in did not work. Reload the page to try again."), { id: "clerk-sign-in", duration: 12_000 });
      if (isRefusal(err)) setLeaving(true);
      else setFailedAt(`${sessionId} ${window.location.pathname}`);
    }
  }, [getToken, otherPerson, refreshUser, router, sessionId, userId]);

  const leave = useCallback(async () => {
    try {
      await signOut({ redirectUrl: "/login" });
    } catch {
      toast.error("You are signed out of TeamFlow, but not yet of Clerk. Reload the page to try again.", { id: "clerk-sign-out" });
      setFailedAt(`${sessionId} ${window.location.pathname}`);
    }
  }, [signOut, sessionId]);

  useEffect(() => {
    if (busyRef.current || (step !== "exchange" && step !== "sign-out")) return;
    busyRef.current = true;
    void (async () => {
      setBusy(true);
      await (step === "exchange" ? exchange() : leave());
      busyRef.current = false;
      setBusy(false);
    })();
  }, [step, busy, pathname, exchange, leave]);

  return <ClerkSyncContext.Provider value={{ isSyncing: step === "exchange" }}>{children}</ClerkSyncContext.Provider>;
}

export function ClerkSyncProvider({ children }: { children: React.ReactNode }) {
  return CLERK_PUBLISHABLE_KEY ? <ClerkAuthSyncBridge>{children}</ClerkAuthSyncBridge> : <>{children}</>;
}
