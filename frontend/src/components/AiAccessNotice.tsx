"use client";

import { PowerOff } from "lucide-react";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { useAuth } from "@/lib/auth";

/** Shown where AI agents are started, in a workspace that may not use them. Nothing starts them where they are off. */
export function AiAccessNotice() {
  const { user } = useAuth();
  if (!agentRunsAreOn() || user?.organization_ai_allowed !== false) return null;
  return (
    <div role="note" className="flex items-start gap-2 rounded-control border border-line bg-bg p-3 text-xs text-ink-muted">
      <PowerOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <p>
        AI agents are not switched on for this workspace. The operator of this TeamFlow has to allow them first. Everything
        else works.
      </p>
    </div>
  );
}
