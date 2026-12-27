"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import {
  useCustomAgents,
  useSaveCustomAgent,
  type CustomAgent,
  type CustomAgentInput,
} from "@/lib/custom-agents";

const LABEL = "block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1";
const HINT = "mt-1 text-[11px] text-slate-500 dark:text-slate-400";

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
      <div>
        <label htmlFor="agent-name" className={LABEL}>Name</label>
        <Input
          id="agent-name"
          required
          maxLength={100}
          value={form.name}
          onChange={(e) => change({ name: e.target.value })}
          placeholder="Release Notes Writer"
        />
      </div>
      <div>
        <label htmlFor="agent-title" className={LABEL}>Role</label>
        <Input
          id="agent-title"
          required
          maxLength={120}
          value={form.title}
          onChange={(e) => change({ title: e.target.value })}
          placeholder="Writes release notes from finished tickets"
        />
      </div>
      <div>
        <label htmlFor="agent-instructions" className={LABEL}>Instructions</label>
        <textarea
          id="agent-instructions"
          required
          rows={7}
          maxLength={8000}
          value={form.instructions}
          onChange={(e) => change({ instructions: e.target.value })}
          placeholder="What the agent should do with a ticket, and how its answer should look"
          className="w-full rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        />
        <p className={HINT}>Sent to the language model on every run. Don&apos;t put passwords or keys here.</p>
      </div>
      <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
        <input
          type="checkbox"
          checked={form.can_write_code}
          onChange={(e) => change({ can_write_code: e.target.checked })}
          className="mt-0.5"
        />
        <span>
          <span className="font-bold">Can write code</span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            Commits files to a branch of the project&apos;s repository. People still review and merge.
          </span>
        </span>
      </label>
      {agent && (
        <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => change({ is_active: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <span className="font-bold">Turned on</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
              An agent that is off keeps its tickets but can&apos;t work on them.
            </span>
          </span>
        </label>
      )}
      <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          <span>{agent ? "Save changes" : "Add agent"}</span>
        </Button>
      </div>
    </form>
  );
}

function EditCustomAgent({ userId, onClose }: { userId: number; onClose: () => void }) {
  const { data: agents, isLoading } = useCustomAgents();
  const agent = agents?.find((item) => item.user === userId);
  if (agent) return <CustomAgentForm agent={agent} onClose={onClose} />;
  return (
    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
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
      title={userId === undefined ? "Add an AI Agent" : "Edit AI Agent"}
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
