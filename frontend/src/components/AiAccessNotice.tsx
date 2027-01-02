"use client";

import { PowerOff } from "lucide-react";
import { useAuth } from "@/lib/auth";

/** Shown where AI agents are started, in a workspace that may not use them. */
export function AiAccessNotice() {
  const { user } = useAuth();
  if (user?.organization_ai_allowed !== false) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-control border border-line bg-surface-sunken p-3 text-sm text-ink-muted">
      <PowerOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>
        AI agents are not switched on for this workspace. The operator of this TeamFlow has to allow them first. Everything
        else works.
      </p>
    </div>
  );
}
