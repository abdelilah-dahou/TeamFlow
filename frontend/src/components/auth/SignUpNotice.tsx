import { MailPlus } from "lucide-react";
import { usePasswordSignIn } from "@/lib/registration";

/** Shown in place of the sign-up form to somebody without a valid invitation link. */
export function SignUpClosed() {
  const passwords = usePasswordSignIn();
  return (
    <div role="note" className="flex items-start gap-3 rounded-control border border-line bg-bg p-4 text-xs text-ink-muted">
      <MailPlus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="space-y-2 leading-relaxed">
        <p className="font-bold text-ink">You need an invitation link to make an account.</p>
        <p>
          Ask the owner or an admin of a TeamFlow workspace to invite you. They copy a link on their team page and send it
          to you. Open that link to {passwords ? "choose your password" : "make your account"}.
        </p>
        <p>A link works once, for one email address, and for 7 days.</p>
      </div>
    </div>
  );
}

/** Why the link that was opened does not work. */
export function LinkProblem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-control border border-red-line bg-red-soft p-3 text-xs leading-relaxed text-red-text">
      {children}
    </p>
  );
}
