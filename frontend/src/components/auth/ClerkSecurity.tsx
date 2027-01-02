"use client";

import { useClerk } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";

/** On the settings page where passwords are off: TeamFlow keeps none, so there is nothing to change here. */
export function ClerkSecurity() {
  const clerk = useClerk();
  return (
    <Panel title="Signing in">
      <p className="mb-5 max-w-prose text-sm text-ink-muted">
        You sign in with Clerk. Your password, connected accounts and devices are managed there; TeamFlow keeps no password.
      </p>
      <Button variant="secondary" onClick={() => clerk.openUserProfile()}>Manage sign-in</Button>
    </Panel>
  );
}
