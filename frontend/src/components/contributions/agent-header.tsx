"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { CustomAgentModal } from "@/components/CustomAgentModal";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import type { ContributingAgent } from "@/lib/contributions";
import { AgentTypeBadge, Avatar, roleLabel } from "@/lib/ui";
import { AgentBadges } from "./agent-card";

export function AgentHeader({ agent }: { agent: ContributingAgent }) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const canEdit = agent.is_custom && (user?.role === "ceo" || user?.role === "admin");

  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <Avatar name={agent.name} size={56} isAi />
        <div className="min-w-0">
          <h1 className="break-words text-[26px] font-bold leading-8 sm:text-2xl">{agent.name}</h1>
          <p className="text-sm text-ink-muted">{agent.title || roleLabel(agent.role, true)}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <AgentTypeBadge role={agent.role} isAi />
            <AgentBadges agent={agent} />
          </div>
        </div>
      </div>
      {canEdit && (
        <Button variant="secondary" onClick={() => setEditing(true)}>
          <Pencil className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          Edit agent
        </Button>
      )}
      {editing && agent.user_id !== null && <CustomAgentModal userId={agent.user_id} onClose={() => setEditing(false)} />}
    </header>
  );
}
