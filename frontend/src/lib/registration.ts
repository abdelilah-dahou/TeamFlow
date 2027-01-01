import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiErrorDetail, apiFetch, ApiError } from "./api";

interface Invitation {
  email: string;
  workspace: string;
  role: string;
}

/** What the sign-up page can offer: anybody may register, nobody without a link, or one invited person. */
export type SignUp =
  | { state: "loading" }
  | { state: "open" | "closed"; problem?: string }
  | { state: "invited"; code: string; invitation: Invitation };

const PARAMETER = "invitation";

/** The code sits behind "#": browsers never send that part to a server, so it reaches no log. */
export function invitationLink(origin: string, code: string): string {
  return `${origin}/login#${PARAMETER}=${encodeURIComponent(code)}`;
}

export function invitationCode(hash: string): string {
  return new URLSearchParams(hash.replace(/^#/, "")).get(PARAMETER) ?? "";
}

function useInvitationCode(): string {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener("hashchange", changed);
      return () => window.removeEventListener("hashchange", changed);
    },
    () => invitationCode(window.location.hash),
    () => ""
  );
}

const retry = (failures: number, error: Error) => failures < 2 && !(error instanceof ApiError && error.status < 500);

/** Undefined until the server answered. Without an answer, the page behaves as if a link were needed. */
export function useRegistrationMode(): "open" | "invited" | undefined {
  const { data, isError } = useQuery({
    queryKey: ["registration"],
    queryFn: () => apiFetch<{ registration: "open" | "invited" }>("/auth/registration/", { auth: false }),
    staleTime: 5 * 60_000,
    retry,
  });
  return isError ? "invited" : data?.registration;
}

export function useSignUp(): { code: string; signUp: SignUp } {
  const code = useInvitationCode();
  const mode = useRegistrationMode();
  const link = useQuery({
    queryKey: ["registration", code],
    queryFn: () => apiFetch<Invitation>("/auth/invitation/", { method: "POST", body: { code }, auth: false }),
    enabled: Boolean(code),
    staleTime: 60_000,
    retry,
  });
  return { code, signUp: signUpOf(mode, code, link) };
}

export function signUpOf(
  mode: "open" | "invited" | undefined,
  code: string,
  link: { data?: Invitation; error: Error | null }
): SignUp {
  if (code && link.data) return { state: "invited", code, invitation: link.data };
  if (!mode || (code && !link.error)) return { state: "loading" };
  const problem = code ? apiErrorDetail(link.error, "The invitation link could not be checked. Reload the page to try again.") : undefined;
  return { state: mode === "open" ? "open" : "closed", problem };
}
