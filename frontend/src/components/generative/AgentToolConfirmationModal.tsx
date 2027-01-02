"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { StatusDot } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";
import type { ToolConfirmationRequest } from "@/lib/useAgentStream";

interface AgentToolConfirmationModalProps {
  request: ToolConfirmationRequest;
  onResolve: (approved: boolean, feedback?: string) => void;
  onClose: () => void;
  /** False for people who may not decide releases; they see the request, not the buttons. */
  canDecide?: boolean;
  busy?: boolean;
}

/** An agent stops here and asks a person before it does something that cannot be taken back. */
export function AgentToolConfirmationModal({ request, onResolve, onClose, canDecide = true, busy = false }: AgentToolConfirmationModalProps) {
  const [feedback, setFeedback] = useState("");
  const reason = feedback.trim();
  const facts = Object.entries(request.arguments ?? {}).filter(([, value]) => value !== "" && value !== null && value !== undefined);

  return (
    <Modal isOpen onClose={onClose} title={request.title || valueLabel(request.toolName)} description="An agent has stopped here. It goes on when a person agrees.">
      <div className="space-y-4">
        <StatusDot dot={request.dangerLevel === "high" ? "bg-red" : "bg-warning-text"}>{valueLabel(request.dangerLevel)} risk</StatusDot>
        <p className="text-sm text-ink">{request.description}</p>
        {facts.length > 0 && (
          <dl className="divide-y divide-line rounded-control border border-line text-xs">
            {facts.map(([name, value]) => (
              <div key={name} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
                <dt className="text-ink-muted">{valueLabel(name)}</dt>
                <dd className="break-all font-mono text-ink">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
              </div>
            ))}
          </dl>
        )}
        {canDecide ? (
          <Field label="Reason (required to reject)">
            <Input value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          </Field>
        ) : (
          <p className="text-xs text-ink-muted">Waiting for a workspace owner or admin to approve this release.</p>
        )}
      </div>
      {canDecide && (
        <ModalActions>
          <Button
            variant="secondary"
            disabled={busy || !reason}
            title={reason ? undefined : "Type a reason to reject"}
            onClick={() => onResolve(false, reason)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Reject release</span>
          </Button>
          <Button disabled={busy} onClick={() => onResolve(true, reason)}>
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? "Sending..." : "Approve release"}</span>
          </Button>
        </ModalActions>
      )}
    </Modal>
  );
}
