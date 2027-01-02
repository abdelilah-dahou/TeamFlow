"use client";

import { useDeferredValue, useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { useAiAccessMutation, usePlatformWorkspaces, type PlatformWorkspace } from "@/lib/ai-access";
import { apiErrorDetail } from "@/lib/api";
import { isRefused } from "@/lib/queues";
import { shortDay, StatusDot } from "@/lib/ui";

export default function AiAccessPage() {
  const [typed, setTyped] = useState("");
  const search = useDeferredValue(typed.trim());
  const list = usePlatformWorkspaces(search);
  const change = useAiAccessMutation();

  if (isRefused(list.error)) {
    return (
      <EmptyState
        alert
        icon={Lock}
        title="You don't have access to this page"
        text="Only TeamFlow platform administrators decide which workspaces may use AI agents."
      />
    );
  }

  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="AI access"
        description="AI agents use the operator's paid keys. Only the workspaces you allow here can start them. Stopping a workspace refuses new runs; runs at work may end."
      />
      {list.data?.ai_access === "all" && (
        <p role="note" className="rounded-control border border-line bg-surface-sunken p-3 text-sm text-ink">
          The setting AI_ACCESS_MODE is &quot;all&quot;: every workspace may use AI agents, whatever you choose here.
        </p>
      )}
      <Input
        type="search"
        aria-label="Search workspaces"
        placeholder="Search by workspace or by a member's email"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        className="sm:max-w-sm"
      />
      {list.isError ? (
        <EmptyState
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
  if (!rows) return <p role="status" className="text-sm text-ink-muted">Loading workspaces…</p>;
  if (!rows.length) return <p className="text-sm text-ink-muted">No workspace matches.</p>;
  return (
    <>
      <ul aria-label="Workspaces" className="divide-y divide-line rounded-card border border-line bg-surface">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 basis-56">
              <div className="truncate text-sm font-semibold text-ink">{row.name}</div>
              <div className="truncate text-xs text-ink-muted">
                {row.members} {row.members === 1 ? "person" : "people"}, made on {shortDay(row.created_at)}
                {row.founder && ` by ${row.founder}`}
              </div>
            </div>
            <div className="flex shrink-0 items-center justify-between gap-4 max-sm:w-full">
              <StatusDot dot={row.ai_allowed ? "bg-success-text" : "bg-line-strong"}>{row.ai_allowed ? "AI on" : "AI off"}</StatusDot>
              <Button
                size="sm"
                variant="secondary"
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
