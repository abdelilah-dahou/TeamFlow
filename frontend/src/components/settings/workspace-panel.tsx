"use client";

import { useState } from "react";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Meter } from "@/components/ui/track";
import { useAuth } from "@/lib/auth";
import { useCurrentOrganization, useUpdateOrganizationMutation } from "@/lib/queries";
import type { Organization } from "@/lib/types";
import { shortDay } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

/** The name of this workspace, and how much of its plan is used. */
export function WorkspacePanel({ canManage }: { canManage: boolean }) {
  const { user, refreshUser } = useAuth();
  const { data: currentOrg } = useCurrentOrganization();
  const updateOrgMutation = useUpdateOrganizationMutation();
  const [workspaceNameDraft, setWorkspaceName] = useState<string | null>(null);

  const savedName = currentOrg?.name ?? user?.organization_name ?? "";
  // The saved name shows until the user starts editing it.
  const workspaceName = workspaceNameDraft ?? savedName;

  const handleUpdateWorkspaceName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim()) return;
    try {
      await updateOrgMutation.mutateAsync({ name: workspaceName.trim() });
      await refreshUser();
    } catch {}
  };

  return (
    <Panel
      title="This workspace"
      description={currentOrg && `Made on ${shortDay(currentOrg.created_at)}, on the ${valueLabel(currentOrg.subscription_tier)} plan.`}
      aside={
        <Link href="/billing" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <CreditCard className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          <span>Manage subscription</span>
        </Link>
      }
    >
      <form onSubmit={handleUpdateWorkspaceName} className="flex max-w-md flex-wrap items-end gap-2">
        <Field label="Name" className="min-w-48 flex-1">
          <Input disabled={!canManage || updateOrgMutation.isPending} value={workspaceName} onChange={(e) => setWorkspaceName(e.target.value)} />
        </Field>
        {canManage && (
          <Button
            type="submit"
            variant="secondary"
            isLoading={updateOrgMutation.isPending}
            disabled={!workspaceName.trim() || workspaceName === savedName}
          >
            Rename
          </Button>
        )}
      </form>
      {!canManage && <p className="mt-1.5 text-caption text-ink-muted">Only an owner or admin can rename this workspace.</p>}
      {currentOrg && <Usage workspace={currentOrg} />}
    </Panel>
  );
}

function Usage({ workspace: { metrics, limits } }: { workspace: Organization }) {
  if (!metrics) return null;
  const used: [string, number, number | undefined][] = [
    ["Seats", metrics.members_count, limits?.max_seats],
    ["Projects", metrics.projects_count, limits?.max_projects],
    ["Open tickets", metrics.open_tasks_count, undefined],
    ["Deployments", metrics.deployments_count, undefined],
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 border-t border-line pt-5 sm:grid-cols-4">
      {used.map(([name, count, limit]) => (
        <div key={name}>
          <dt className="text-xs text-ink-muted">{name}</dt>
          <dd className="text-sm font-semibold tabular-nums text-ink">
            {count}
            {limit !== undefined && limit > 0 && <span className="font-normal text-ink-muted"> of {limit}</span>}
          </dd>
          {limit !== undefined && limit > 0 && <Meter value={Math.min(100, Math.round((count / limit) * 100))} label={`${name} used`} />}
        </div>
      ))}
    </dl>
  );
}
