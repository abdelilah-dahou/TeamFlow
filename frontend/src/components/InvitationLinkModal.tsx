"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { invitationLink, usePasswordSignIn } from "@/lib/registration";
import type { InvitedMember } from "@/lib/types";

/** The one time the link can be seen: the server keeps only a hash of its code. */
export function InvitationLinkModal({ invited, onClose }: { invited: InvitedMember; onClose: () => void }) {
  const passwords = usePasswordSignIn();
  const link = invitationLink(window.location.origin, invited.invitation_code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Invitation link copied");
    } catch {
      toast.error("The browser did not allow copying. Select the link and copy it yourself.");
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Invitation link" description={`For ${invited.email}`} maxWidth="md">
      <div className="space-y-4 text-sm text-ink-muted">
        <p>
          <strong className="text-ink">Copy this link now and send it yourself.</strong> TeamFlow sends no email, and the link
          is not shown again.
        </p>
        <div className="flex items-center gap-2">
          <input
            readOnly
            aria-label="Invitation link"
            value={link}
            onFocus={(e) => e.target.select()}
            className={`${fieldClasses} font-mono`}
          />
          <Button onClick={copy}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>Copy</span>
          </Button>
        </div>
        <p>
          It works once, for this address only, until {new Date(invited.invitation_expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.{" "}
          {passwords
            ? "Somebody who already has an account signs in and accepts the invitation there."
            : "They sign up or sign in with Clerk, with this address, and then accept the invitation in TeamFlow."}{" "}
          To make a new link, cancel the invitation and invite them again.
        </p>
      </div>
    </Modal>
  );
}
