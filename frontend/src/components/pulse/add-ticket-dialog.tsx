"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import type { PulseCandidateTask, PulseTimeBlock } from "@/lib/types";
import { STAGES } from "@/lib/ui";

interface AddTicketDialogProps {
  block: PulseTimeBlock;
  tickets: PulseCandidateTask[];
  projectId: number | null;
  isSaving: boolean;
  onAdd: (taskId: number) => void;
  onClose: () => void;
}

/** Chooses an open ticket for one part of the day. */
export function AddTicketDialog({ block, tickets, projectId, isSaving, onAdd, onClose }: AddTicketDialogProps) {
  const [taskId, setTaskId] = useState<number | null>(tickets[0]?.id ?? null);
  const stage = (ticket: PulseCandidateTask) => STAGES.find(({ value }) => value === ticket.status)?.label ?? ticket.status;

  if (tickets.length === 0) {
    return (
      <Modal isOpen onClose={onClose} title={`Plan the ${block}`} maxWidth="md">
        <p className="text-sm text-ink-muted">
          There is no open ticket left to plan. Write one on a board, or ask for one to be given to you.
        </p>
        <ModalActions>
          <Link href={projectId ? `/projects/${projectId}` : "/projects"} className={buttonVariants()}>
            {projectId ? "Open the board" : "Open the projects"}
          </Link>
        </ModalActions>
      </Modal>
    );
  }
  return (
    <Modal isOpen onClose={onClose} title={`Plan the ${block}`} maxWidth="md">
      <Field label="Ticket">
        <Select value={taskId ?? ""} onChange={(e) => setTaskId(Number(e.target.value))}>
          {tickets.map((ticket) => (
            <option key={ticket.id} value={ticket.id}>
              {ticket.title} ({stage(ticket)}, {ticket.project_name})
            </option>
          ))}
        </Select>
      </Field>
      <ModalActions>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!taskId} isLoading={isSaving} onClick={() => taskId && onAdd(taskId)}>
          Add to the {block}
        </Button>
      </ModalActions>
    </Modal>
  );
}
