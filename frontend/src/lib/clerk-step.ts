/** What the page does next about a person's Clerk session. */
type ClerkStep = "wait" | "sign-out" | "exchange" | "nothing";

interface Situation {
  clerkLoaded: boolean;
  clerkSignedIn: boolean;
  /** The person signed out of TeamFlow, or TeamFlow refused them; Clerk has yet to follow. */
  leaving: boolean;
  teamflowLoading: boolean;
  hasTeamflowUser: boolean;
  /** The TeamFlow session belongs to somebody else than who is signed in to Clerk now. */
  otherPerson: boolean;
  /** The last try failed on this very page. Opening another one tries again. */
  failedHere: boolean;
}

/** Clerk keeps its own session. Whoever leaves TeamFlow must leave Clerk too, or they would be signed in again at once. */
export function clerkStep(now: Situation): ClerkStep {
  if (!now.clerkLoaded) return "wait";
  if (!now.clerkSignedIn) return "nothing";
  if (now.leaving) return now.failedHere ? "nothing" : "sign-out";
  if (now.teamflowLoading) return "wait";
  return (now.hasTeamflowUser && !now.otherPerson) || now.failedHere ? "nothing" : "exchange";
}

/** Pages that only lead into TeamFlow: whoever is signed in goes on to the dashboard. */
export function leadsIn(pathname: string): boolean {
  return ["/", "/login"].includes(pathname) || /^\/sign-(in|up)(\/|$)/.test(pathname);
}
