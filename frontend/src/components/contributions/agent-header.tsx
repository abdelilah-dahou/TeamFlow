"use client";

import { useState } from "react";
import { Edit2 } from "lucide-react";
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
    <header className="flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-center gap-4">
        <Avatar name={agent.name} size={56} />
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold text-ink sm:text-3xl">{agent.name}</h1>
          <p className="text-xs text-ink-muted">{agent.title || roleLabel(agent.role, true)}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <AgentTypeBadge role={agent.role} isAi />
            <AgentBadges agent={agent} />
          </div>
        </div>
      </div>
      {canEdit && (
        <Button variant="secondary" onClick={() => setEditing(true)}>
          <Edit2 className="h-4 w-4" aria-hidden="true" />
          Edit agent
        </Button>
      )}
      {editing && agent.user_id !== null && <CustomAgentModal userId={agent.user_id} onClose={() => setEditing(false)} />}
    </header>
  );
}
