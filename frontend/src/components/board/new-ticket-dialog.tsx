"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, textareaClasses } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiFetch } from "@/lib/api";
import { canBeAssigned } from "@/lib/custom-agents";
import type { Priority, Task, TaskStatus, TaskType, User } from "@/lib/types";
import { PRIORITY_STYLES, ROLE_LABELS, STAGES, TASK_TYPE_STYLES } from "@/lib/ui";
import { PRIORITIES, TASK_TYPES } from "./board-filters";

interface NewTicketDialogProps {
  projectId: number;
  stage: TaskStatus;
  people: User[];
  onClose: () => void;
  onCreated: (ticket: Task) => void;
}

export function NewTicketDialog({ projectId, stage, people, onClose, onCreated }: NewTicketDialogProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TaskStatus>(stage);
  const [type, setType] = useState<TaskType>("feature");
  const [priority, setPriority] = useState<Priority>("medium");
  const [assignee, setAssignee] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setIsSaving(true);
    try {
      const created = await apiFetch<Task>("/tasks/", {
        method: "POST",
        body: {
          project: projectId,
          title,
          description,
          status,
          task_type: type,
          priority,
          assignee: assignee ? Number(assignee) : null,
          due_date: dueDate || null,
          pr_url: "",
        },
      });
      toast.success("Created new ticket");
      onCreated(created);
    } catch {
      toast.error("Failed to create ticket");
      setIsSaving(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="New ticket" maxWidth="xl">
      <form onSubmit={createTicket} className="space-y-4">
        <Field label="Title" required>
          <Input
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Implement user login with JWT"
          />
        </Field>
        <Field label="Description" hint="Say when it is done, so that everybody can check the same thing.">
          <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClasses} />
        </Field>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Field label="Stage">
            <Select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
              {STAGES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value as TaskType)}>
              {TASK_TYPES.map((value) => (
                <option key={value} value={value}>
                  {TASK_TYPE_STYLES[value].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {PRIORITY_STYLES[value].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assignee" className="sm:col-span-2">
            <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Nobody yet</option>
              {people.map((m) => (
                <option key={m.id} value={m.id} disabled={!canBeAssigned(m)}>
                  {m.name || m.email} ({ROLE_LABELS[m.role] || m.role})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date" className="max-sm:col-span-2">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <ModalActions>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isSaving}>
            Create ticket
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
