"use client";

import { useClerk } from "@clerk/nextjs";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

/** On the settings page where passwords are off: TeamFlow keeps none, so there is nothing to change here. */
export function ClerkSecurity() {
  const clerk = useClerk();
  return (
    <div className="max-w-md space-y-4">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
        <ShieldCheck className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        <span>Signing in</span>
      </h3>
      <p className="text-xs leading-relaxed text-ink-muted">
        You sign in with Clerk. Your password, connected accounts and devices are managed there; TeamFlow keeps no password.
      </p>
      <Button onClick={() => clerk.openUserProfile()}>Manage sign-in</Button>
    </div>
  );
}
