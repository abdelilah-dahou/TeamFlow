"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, setTokens } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { readSsoAnswer } from "@/lib/sso-callback";
import type { User } from "@/lib/types";
import { AuthFrame, AuthHeading } from "@/components/auth/AuthFrame";
import { Waiting } from "@/components/shell/waiting";
import { Button } from "@/components/ui/button";

interface KeycloakAuthResponse {
  access: string;
  refresh: string;
  user: User;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Your sign-in could not be finished. Try again.";
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function processAuth() {
      const expectedState = window.sessionStorage.getItem("keycloak_oauth_state");
      window.sessionStorage.removeItem("keycloak_oauth_state");
      const answer = readSsoAnswer(window.location.search, window.location.hash, expectedState);
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }
      if (!answer) {
        // Nobody was sent here by a sign-in service.
        router.replace("/login");
        return;
      }
      if ("problem" in answer) {
        setError(answer.problem);
        return;
      }

      try {
        const redirectUri = `${window.location.origin}/auth/callback`;
        const res = await apiFetch<KeycloakAuthResponse>(
          "/auth/keycloak/",
          {
            method: "POST",
            body: {
              code: answer.code,
              redirect_uri: redirectUri,
              token: answer.token,
            },
            auth: false,
          }
        );

        setTokens(res.access, res.refresh);
        await refreshUser();
        router.replace("/dashboard");
      } catch (err) {
        console.error("Keycloak auth exchange error:", err);
        setError(getErrorMessage(err));
      }
    }

    processAuth();
  }, [router, refreshUser]);

  if (!error) return <Waiting text="Signing you in…" />;

  return (
    <AuthFrame>
      <AuthHeading title="You are not signed in" text="The sign-in service sent you back, but the last step did not work." />
      <p role="alert" className="rounded-control border border-red-line bg-red-soft p-3 text-sm text-red-text">
        {error}
      </p>
      <Button className="mt-5 self-start" onClick={() => router.replace("/login")}>
        Back to sign in
      </Button>
    </AuthFrame>
  );
}
