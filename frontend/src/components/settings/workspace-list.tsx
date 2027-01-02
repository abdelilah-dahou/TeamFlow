"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { useAuth } from "@/lib/auth";
import {
  useCreateOrganizationMutation,
  useCurrentOrganization,
  useLeaveOrganizationMutation,
  useOrganizations,
  useSwitchOrganizationMutation,
} from "@/lib/queries";
import { useRegistrationMode } from "@/lib/registration";
import type { Organization } from "@/lib/types";
import { roleLabel } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

/** Every workspace this person is in or invited to. */
export function WorkspaceList() {
  const { user, refreshUser } = useAuth();
  const { data: currentOrg } = useCurrentOrganization();
  const { data: orgsList = [], isLoading: orgsLoading } = useOrganizations();
  const switchOrgMutation = useSwitchOrganizationMutation();
  const leaveOrgMutation = useLeaveOrganizationMutation();
  const mayFoundWorkspace = useRegistrationMode() === "open" || Boolean(user?.is_staff);
  const [showCreateOrg, setShowCreateOrg] = useState(false);

  const handleSwitchOrg = async (orgId: number) => {
    try {
      await switchOrgMutation.mutateAsync(orgId);
      await refreshUser();
    } catch {}
  };

  // Leaving also declines a pending invitation.
  const handleLeaveOrg = async (orgId: number) => {
    try {
      await leaveOrgMutation.mutateAsync(orgId);
      await refreshUser();
    } catch {}
  };

  return (
    <Panel
      title="Your workspaces"
      description="Everything you see belongs to one workspace. Change to another one here."
      aside={
        mayFoundWorkspace && (
          <Button variant="secondary" size="sm" onClick={() => setShowCreateOrg(true)}>
            <Plus className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <span>New workspace</span>
          </Button>
        )
      }
    >
      {orgsLoading && <p className="text-sm text-ink-muted">Loading your workspaces…</p>}
      {!orgsLoading && orgsList.length === 0 && <p className="text-sm text-ink-muted">You are in no other workspace.</p>}
      <ul className="-mx-4 -mb-4 divide-y divide-line border-t border-line empty:hidden sm:-mx-6 sm:-mb-6">
        {orgsList.map((org) => (
          <WorkspaceRow
            key={org.id}
            org={org}
            isCurrent={org.membership_status !== "invited" && (org.id === (currentOrg?.id || user?.organization) || Boolean(org.is_current))}
            isBusy={switchOrgMutation.isPending || leaveOrgMutation.isPending}
            onSwitch={() => handleSwitchOrg(org.id)}
            onLeave={() => handleLeaveOrg(org.id)}
          />
        ))}
      </ul>
      {showCreateOrg && <NewWorkspaceDialog onClose={() => setShowCreateOrg(false)} />}
    </Panel>
  );
}

interface WorkspaceRowProps {
  org: Organization;
  isCurrent: boolean;
  isBusy: boolean;
  onSwitch: () => void;
  onLeave: () => void;
}

function WorkspaceRow({ org, isCurrent, isBusy, onSwitch, onLeave }: WorkspaceRowProps) {
  const isInvitation = org.membership_status === "invited";
  const facts = [
    org.role ? `You are ${roleLabel(org.role)}` : "You have no seat here",
    isInvitation && org.invited_by && `invited by ${org.invited_by}`,
    `${valueLabel(org.subscription_tier)} plan`,
  ].filter(Boolean);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
      <div className="min-w-0 flex-1 basis-56">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          {isCurrent && <span className="h-2 w-2 shrink-0 rotate-45 bg-red" aria-hidden="true" />}
          <span className="truncate">{org.name}</span>
        </p>
        <p className="text-xs text-ink-muted">{facts.join(", ")}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {org.membership_status && (
          <Button variant="ghost" size="sm" onClick={onLeave} disabled={isBusy}>
            {isInvitation ? "Decline" : "Leave"}
          </Button>
        )}
        {isCurrent ? (
          <span className="px-3 text-xs font-semibold text-ink">You are here</span>
        ) : (
          <Button variant="secondary" size="sm" onClick={onSwitch} disabled={isBusy}>
            {isInvitation ? "Accept" : "Switch"}
          </Button>
        )}
      </div>
    </li>
  );
}

function NewWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const { refreshUser } = useAuth();
  const createOrgMutation = useCreateOrganizationMutation();
  const [newOrgName, setNewOrgName] = useState("");

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      await createOrgMutation.mutateAsync({ name: newOrgName.trim() });
      await refreshUser();
      onClose();
    } catch {}
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="New workspace"
      description="You become its CEO and keep your other workspaces. You can make three. It starts on the Starter plan."
      maxWidth="md"
    >
      <form onSubmit={handleCreateOrg}>
        <Field label="Workspace name" required>
          <Input required autoFocus value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} placeholder="e.g. Acme Studio" />
        </Field>
        <ModalActions>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={createOrgMutation.isPending} disabled={!newOrgName.trim()}>
            Create & switch
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
