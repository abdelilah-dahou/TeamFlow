"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useRemoveMemberMutation, useUpdateMemberRoleMutation } from "@/lib/queries";
import type { HumanRole, User } from "@/lib/types";
import { RoleSelect } from "./role-select";

/** Changes somebody's role, or takes them out of the workspace. */
export function MemberDialog({ member, isOwner, onClose }: { member: User; isOwner: boolean; onClose: () => void }) {
  const updateRole = useUpdateMemberRoleMutation();
  const removeMember = useRemoveMemberMutation();
  const [role, setRole] = useState<HumanRole>((member.role as HumanRole) || "member");
  const [isSure, setIsSure] = useState(false);
  const isInvited = member.membership_status === "invited";

  async function save() {
    try {
      await updateRole.mutateAsync({ userId: member.id, role });
      onClose();
    } catch {
      // The mutation already reported the error.
    }
  }

  async function remove() {
    if (!isSure) {
      setIsSure(true);
      return;
    }
    try {
      await removeMember.mutateAsync(member.id);
      onClose();
    } catch {
      // The mutation already reported the error.
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={member.name || member.email} description={member.name ? member.email : undefined} maxWidth="md">
      <Field label="Role in this workspace">
        <RoleSelect value={role} onChange={setRole} isOwner={isOwner} />
      </Field>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} isLoading={updateRole.isPending} disabled={role === member.role}>
          Save role
        </Button>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="max-w-[34ch] text-xs text-ink-muted">
          {isInvited ? "Without the invitation, their link stops working." : "They lose access at once. Their tickets and comments stay."}
        </p>
        <Button variant="danger" onClick={remove} isLoading={removeMember.isPending}>
          {isSure ? "Confirm removal" : isInvited ? "Cancel invitation" : "Remove from workspace"}
        </Button>
      </div>
    </Modal>
  );
}
