import { useEffect, useSyncExternalStore } from "react";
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

const REMEMBERED = "teamflow_invitation";

/** Clerk's sign-up has pages of its own and may leave for Google and back; the code must still be there then. */
function rememberInvitation(code: string) {
  sessionStorage.setItem(REMEMBERED, code);
}

/** The invitation was used, or the person signed in with another account. */
export function forgetInvitation() {
  sessionStorage.removeItem(REMEMBERED);
}

const rememberedInvitation = () => sessionStorage.getItem(REMEMBERED) ?? "";

function useInvitationCode(remembered: boolean): string {
  return useSyncExternalStore(
    (changed) => {
      window.addEventListener("hashchange", changed);
      return () => window.removeEventListener("hashchange", changed);
    },
    () => invitationCode(window.location.hash) || (remembered ? rememberedInvitation() : ""),
    () => ""
  );
}

const retry = (failures: number, error: Error) => failures < 2 && !(error instanceof ApiError && error.status < 500);

interface WaysIn {
  registration: "open" | "invited";
  password_sign_in?: boolean;
}

/** The server's own answer about who may come in, and how. */
function useWaysIn() {
  return useQuery({
    queryKey: ["registration"],
    queryFn: () => apiFetch<WaysIn>("/auth/registration/", { auth: false }),
    staleTime: 5 * 60_000,
    retry,
  });
}

/** Without an answer, a page that has Clerk offers only that: the server would refuse a password it does not accept. */
export function offersPasswords(answer: Partial<WaysIn> | undefined, hasClerk: boolean): boolean {
  return answer ? answer.password_sign_in !== false : !hasClerk;
}

/** Whether pages may speak of passwords at all. */
export function usePasswordSignIn(): boolean {
  return offersPasswords(useWaysIn().data, Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY));
}

/** Undefined until the server answered. Without an answer, the page behaves as if a link were needed. */
export function useRegistrationMode(): "open" | "invited" | undefined {
  const { data, isError } = useWaysIn();
  return isError ? "invited" : data?.registration;
}

/** With `remembered`, also a link that was opened earlier in this tab. */
export function useSignUp({ remembered = false } = {}): { code: string; signUp: SignUp } {
  const code = useInvitationCode(remembered);
  const mode = useRegistrationMode();
  const link = useQuery({
    queryKey: ["registration", code],
    queryFn: () => apiFetch<Invitation>("/auth/invitation/", { method: "POST", body: { code }, auth: false }),
    enabled: Boolean(code),
    staleTime: 60_000,
    retry,
  });
  useEffect(() => {
    if (code) rememberInvitation(code);
  }, [code]);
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
