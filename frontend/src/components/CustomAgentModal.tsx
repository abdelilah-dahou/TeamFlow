"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, textareaClasses } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import {
  useCustomAgents,
  useSaveCustomAgent,
  type CustomAgent,
  type CustomAgentInput,
} from "@/lib/custom-agents";

const BLANK: CustomAgentInput = {
  name: "",
  title: "",
  instructions: "",
  can_write_code: false,
  is_active: true,
};

export function CustomAgentForm({ agent, onClose }: { agent?: CustomAgent; onClose: () => void }) {
  const save = useSaveCustomAgent(agent?.id);
  const [form, setForm] = useState<CustomAgentInput>(() => {
    if (!agent) return BLANK;
    const { name, title, instructions, can_write_code, is_active } = agent;
    return { name, title, instructions, can_write_code, is_active };
  });
  const change = (patch: Partial<CustomAgentInput>) => setForm((current) => ({ ...current, ...patch }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await save.mutateAsync({
        ...form,
        name: form.name.trim(),
        title: form.title.trim(),
        instructions: form.instructions.trim(),
      });
      onClose();
    } catch {
      // The mutation already reported the error.
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Field label="Name" required>
        <Input
          required
          maxLength={100}
          value={form.name}
          onChange={(e) => change({ name: e.target.value })}
          placeholder="Release notes writer"
        />
      </Field>
      <Field label="Role" required>
        <Input
          required
          maxLength={120}
          value={form.title}
          onChange={(e) => change({ title: e.target.value })}
          placeholder="Writes release notes from finished tickets"
        />
      </Field>
      <Field label="Instructions" required hint="Sent to the language model on every run. Don't put passwords or keys here.">
        <textarea
          required
          rows={7}
          maxLength={8000}
          value={form.instructions}
          onChange={(e) => change({ instructions: e.target.value })}
          placeholder="What the agent should do with a ticket, and how its answer should look"
          className={textareaClasses}
        />
      </Field>
      <label className="flex cursor-pointer items-start gap-3 text-xs text-ink">
        <input
          type="checkbox"
          checked={form.can_write_code}
          onChange={(e) => change({ can_write_code: e.target.checked })}
          className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-red"
        />
        <span>
          <span className="font-semibold">Can write code</span>
          <span className="block text-caption text-ink-muted">
            Commits files to a branch of the project&apos;s repository. People still review and merge.
          </span>
        </span>
      </label>
      {agent && (
        <label className="flex cursor-pointer items-start gap-3 text-xs text-ink">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => change({ is_active: e.target.checked })}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-red"
          />
          <span>
            <span className="font-semibold">Turned on</span>
            <span className="block text-caption text-ink-muted">
              An agent that is off keeps its tickets but can&apos;t work on them.
            </span>
          </span>
        </label>
      )}
      <ModalActions>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" isLoading={save.isPending}>
          {agent ? "Save changes" : "Add agent"}
        </Button>
      </ModalActions>
    </form>
  );
}

function EditCustomAgent({ userId, onClose }: { userId: number; onClose: () => void }) {
  const { data: agents, isLoading } = useCustomAgents();
  const agent = agents?.find((item) => item.user === userId);
  if (agent) return <CustomAgentForm agent={agent} onClose={onClose} />;
  return (
    <p className="py-6 text-center text-xs text-ink-muted">
      {isLoading ? "Loading the agent..." : "The agent's settings could not be loaded. Close this and try again."}
    </p>
  );
}

/** Adds an AI agent, or edits the one holding the seat `userId`. Render it only while it is open. */
export function CustomAgentModal({ userId, onClose }: { userId?: number; onClose: () => void }) {
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={userId === undefined ? "Add an AI agent" : "Edit AI agent"}
      description="Assign it a ticket, then run it from that ticket. It replies there and hands the work to a person for review."
    >
      {userId === undefined ? (
        <CustomAgentForm onClose={onClose} />
      ) : (
        <EditCustomAgent userId={userId} onClose={onClose} />
      )}
    </Modal>
  );
}
