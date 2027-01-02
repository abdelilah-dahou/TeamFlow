"use client";

import { useState } from "react";
import { Check, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, textareaClasses } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";

interface QaDecisionProps {
  onApprove: () => void;
  /** Sends the ticket back. Answers whether the server took it. */
  onReject: (reason: string) => Promise<boolean>;
}

/** The step between "QA" and "Done", for those who may take it. */
export function QaDecision({ onApprove, onReject }: QaDecisionProps) {
  const [isRejecting, setIsRejecting] = useState(false);
  const [reason, setReason] = useState("");

  async function reject(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim() || !(await onReject(reason))) return;
    setIsRejecting(false);
    setReason("");
  }

  return (
    <section aria-label="QA decision" className="rounded-card border border-line-strong p-4">
      <h3 className="text-base font-bold">Does it work as the ticket says?</h3>
      <p className="mt-0.5 text-xs text-ink-muted">Try it out first. If it fails, say why: the ticket goes back to In progress with your reason.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={onApprove}>
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>Approve and close</span>
        </Button>
        <Button variant="secondary" onClick={() => setIsRejecting(true)}>
          <Undo2 className="h-4 w-4" aria-hidden="true" />
          <span>Send back</span>
        </Button>
      </div>
      <Modal
        isOpen={isRejecting}
        onClose={() => setIsRejecting(false)}
        title="What has to be better?"
        description="Your reason stays on the ticket for whoever works on it next."
        maxWidth="md"
      >
        <form onSubmit={reject}>
          <Field label="Reason" required>
            <textarea required autoFocus rows={4} value={reason} onChange={(e) => setReason(e.target.value)} className={textareaClasses} />
          </Field>
          <ModalActions>
            <Button variant="ghost" onClick={() => setIsRejecting(false)}>
              Cancel
            </Button>
            <Button type="submit">Send back</Button>
          </ModalActions>
        </form>
      </Modal>
    </section>
  );
}

/** Why QA sent the ticket back. */
export function QaNote({ reason }: { reason?: string }) {
  return (
    <div role="note" className="rounded-card border border-red-line bg-red-soft p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-red-text">
        <Undo2 className="h-4 w-4" aria-hidden="true" />
        Sent back by QA
      </p>
      <p className="mt-1 whitespace-pre-wrap text-ink">{reason || "The reason is in the comments."}</p>
    </div>
  );
}
