import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Leads to Clerk's own forms; alone, or above the form for email and password. */
export function ClerkEntry({ mode, alone }: { mode: "login" | "register"; alone: boolean }) {
  const isNew = mode === "register";
  return (
    <div className="space-y-5">
      <Link
        href={isNew ? "/sign-up" : "/sign-in"}
        className={buttonVariants({ variant: alone ? "default" : "secondary", size: alone ? "lg" : "md", className: "w-full" })}
      >
        <ShieldCheck className={alone ? "h-4 w-4" : "h-4 w-4 text-ink-muted"} aria-hidden="true" />
        <span>{isNew ? "Sign up with Clerk" : "Continue with Clerk"}</span>
      </Link>
      {!alone && (
        <div className="flex items-center gap-3 text-xs text-ink-muted">
          <span className="h-px flex-1 bg-line" />
          <span>Or continue with email</span>
          <span className="h-px flex-1 bg-line" />
        </div>
      )}
    </div>
  );
}

/** Passwords are off, but this copy of the web app was built without Clerk. */
export function NoWayIn() {
  return (
    <p role="alert" className="rounded-control border border-red-line bg-red-soft p-3 text-sm text-red-text">
      Signing in is not set up completely on this site. Ask the people who run it.
    </p>
  );
}
