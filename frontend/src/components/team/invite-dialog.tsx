"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { useInviteMemberMutation } from "@/lib/queries";
import type { HumanRole, InvitedMember } from "@/lib/types";
import { RoleSelect } from "./role-select";

interface InviteDialogProps {
  isOwner: boolean;
  onClose: () => void;
  onInvited: (answer: InvitedMember) => void;
}

export function InviteDialog({ isOwner, onClose, onInvited }: InviteDialogProps) {
  const inviteMember = useInviteMemberMutation();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<HumanRole>("member");

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    try {
      onInvited(await inviteMember.mutateAsync({ email: email.trim(), name: name.trim() || undefined, role }));
    } catch {
      // The mutation already reported the error.
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Invite a person"
      description="You get a link to copy and send. They make their account with it, or sign in and accept."
      maxWidth="md"
    >
      <form onSubmit={invite} className="space-y-4">
        <Field label="Email address" required>
          <Input required autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="member@company.com" />
        </Field>
        <Field label="Full name">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Role in this workspace" required>
          <RoleSelect value={role} onChange={setRole} isOwner={isOwner} />
        </Field>
        <ModalActions>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={inviteMember.isPending}>
            Create invitation
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
