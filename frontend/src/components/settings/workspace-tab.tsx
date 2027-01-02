"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { InvitationLinkModal } from "@/components/InvitationLinkModal";
import { InviteDialog } from "@/components/team/invite-dialog";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { useAuth } from "@/lib/auth";
import type { InvitedMember } from "@/lib/types";
import { WorkspaceList } from "./workspace-list";
import { WorkspacePanel } from "./workspace-panel";

export function WorkspaceTab() {
  const { user } = useAuth();
  const [isInviting, setIsInviting] = useState(false);
  const [invited, setInvited] = useState<InvitedMember | null>(null);

  const isOwner = user?.role === "ceo";
  const canManage = isOwner || user?.role === "admin";

  return (
    <>
      <WorkspacePanel canManage={canManage} />
      {canManage && (
        <Panel
          title="Invite a person"
          description="You get a link to copy and send. They make their account with it, or sign in and accept."
          aside={
            <Button variant="secondary" size="sm" onClick={() => setIsInviting(true)}>
              <UserPlus className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span>Invite</span>
            </Button>
          }
        />
      )}
      <WorkspaceList />
      {invited && <InvitationLinkModal invited={invited} onClose={() => setInvited(null)} />}
      {isInviting && (
        <InviteDialog
          isOwner={isOwner}
          onClose={() => setIsInviting(false)}
          onInvited={(answer) => {
            setInvited(answer);
            setIsInviting(false);
          }}
        />
      )}
    </>
  );
}
