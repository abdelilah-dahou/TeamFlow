"use client";

import { useDeferredValue, useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { QueueNotice } from "@/components/queues/queue-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { useAiAccessMutation, usePlatformWorkspaces, type PlatformWorkspace } from "@/lib/ai-access";
import { apiErrorDetail } from "@/lib/api";
import { isRefused } from "@/lib/queues";

export default function AiAccessPage() {
  const [typed, setTyped] = useState("");
  const search = useDeferredValue(typed.trim());
  const list = usePlatformWorkspaces(search);
  const change = useAiAccessMutation();

  if (isRefused(list.error)) {
    return (
      <QueueNotice
        alert
        icon={Lock}
        title="You don't have access to this page"
        text="Only TeamFlow platform administrators decide which workspaces may use AI agents."
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="border-b border-line pb-5">
        <h1 className="text-3xl font-bold text-ink">AI access</h1>
        <p className="mt-1 max-w-2xl text-xs text-ink-muted">
          AI agents use the operator&apos;s paid keys. Only the workspaces you allow here can start them. Stopping a workspace
          refuses new runs; runs at work may end.
        </p>
      </header>
      {!agentRunsAreOn() && (
        <p role="note" className="rounded-control border border-line bg-surface-raised p-3 text-xs text-ink">
          The built-in AI agents are switched off for this whole TeamFlow. What you choose here counts once they are on again.
        </p>
      )}
      {list.data?.ai_access === "all" && (
        <p role="note" className="rounded-control border border-line bg-surface-raised p-3 text-xs text-ink">
          The setting AI_ACCESS_MODE is &quot;all&quot;: every workspace may use AI agents, whatever you choose here.
        </p>
      )}
      <input
        type="search"
        aria-label="Search workspaces"
        placeholder="Search by workspace or by a member's email"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        className={fieldClasses}
      />
      {list.isError ? (
        <QueueNotice
          alert
          icon={AlertTriangle}
          title="The list is unavailable"
          text={apiErrorDetail(list.error, "The server did not answer.")}
        />
      ) : (
        <Workspaces
          rows={list.data?.workspaces}
          total={list.data?.total ?? 0}
          changing={change.isPending ? change.variables.id : null}
          onChange={(row) => change.mutate({ id: row.id, ai_allowed: !row.ai_allowed })}
        />
      )}
    </div>
  );
}

interface WorkspacesProps {
  rows?: PlatformWorkspace[];
  total: number;
  changing: number | null;
  onChange: (row: PlatformWorkspace) => void;
}

function Workspaces({ rows, total, changing, onChange }: WorkspacesProps) {
  if (!rows) return <p role="status" className="text-xs text-ink-muted">Loading workspaces…</p>;
  if (!rows.length) return <p className="text-xs text-ink-muted">No workspace matches.</p>;
  return (
    <>
      <ul aria-label="Workspaces" className="divide-y divide-line rounded-card border border-line bg-surface">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-4 p-4">
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-ink">{row.name}</div>
              <div className="truncate text-xs text-ink-muted">
                {row.founder ? `Made by ${row.founder} · ` : ""}
                {row.members} {row.members === 1 ? "person" : "people"} · {new Date(row.created_at).toLocaleDateString()}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Badge variant={row.ai_allowed ? "success" : "default"}>{row.ai_allowed ? "AI on" : "AI off"}</Badge>
              <Button
                size="sm"
                variant={row.ai_allowed ? "secondary" : "default"}
                isLoading={changing === row.id}
                disabled={changing !== null}
                aria-label={`${row.ai_allowed ? "Stop" : "Allow"} AI agents for ${row.name}`}
                onClick={() => onChange(row)}
              >
                {row.ai_allowed ? "Stop" : "Allow"}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {total > rows.length && (
        <p className="text-xs text-ink-muted">
          The newest {rows.length} of {total}. Search to find the others.
        </p>
      )}
    </>
  );
}
