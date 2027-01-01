"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, setTokens } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { readSsoAnswer } from "@/lib/sso-callback";
import type { User } from "@/lib/types";
import { Wordmark } from "@/components/Wordmark";
import { buttonVariants } from "@/components/ui/button";

interface KeycloakAuthResponse {
  access: string;
  refresh: string;
  user: User;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Failed to exchange Keycloak session.";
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

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg p-4 text-center">
      <div className="w-full max-w-sm rounded-card bg-surface p-8 border border-line">
        <div className="mb-5">
          <Wordmark />
        </div>
        <h2 className="text-base font-bold text-ink">
          {error ? "SSO authentication notice" : "Signing you in..."}
        </h2>
        <p className="mt-2 text-xs text-ink-muted leading-relaxed">
          {error
            ? error
            : "Validating your identity and setting up your TeamFlow workspace session."}
        </p>

        {error && (
          <button
            onClick={() => router.replace("/login")}
            className={buttonVariants({ className: "mt-4" })}
          >
            Back to login
          </button>
        )}
      </div>
    </div>
  );
}
