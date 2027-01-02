"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AiAccessNotice } from "@/components/AiAccessNotice";
import { Button } from "@/components/ui/button";
import { Field, textareaClasses } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { apiErrorDetail, apiFetch } from "@/lib/api";

interface PmGenerateTasksResponse {
  pm_summary?: string;
  tasks_created_count?: number;
}

const EXAMPLES = [
  "Sign-in by e-mail link, with a page to manage open sessions",
  "Monthly subscriptions with Stripe: checkout, invoices, cancellation",
  "A message in Slack when a deployment fails",
];

/** Gives a plan to the PM agent, which writes it out as tickets. */
export function PlanDialog({ projectId, onClose, onPlanned }: { projectId: number; onClose: () => void; onPlanned: () => void }) {
  const [plan, setPlan] = useState("");
  const [isPlanning, setIsPlanning] = useState(false);

  async function makeTickets(e: React.FormEvent) {
    e.preventDefault();
    if (!plan.trim()) {
      toast.error("Write down what you want to build first");
      return;
    }
    setIsPlanning(true);
    try {
      const res = await apiFetch<PmGenerateTasksResponse>(`/projects/${projectId}/pm_generate_tasks/`, {
        method: "POST",
        body: { plan: plan.trim() },
      });
      toast.success(res.tasks_created_count ? `The PM agent wrote ${res.tasks_created_count} tickets` : "The PM agent wrote the tickets");
      onPlanned();
    } catch (err) {
      toast.error(apiErrorDetail(err, err instanceof Error ? err.message : "The tickets could not be made"));
      setIsPlanning(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Plan with AI"
      description="Describe what you want to build. The PM agent splits it into tickets and gives each one to an agent."
      maxWidth="xl"
    >
      <form onSubmit={makeTickets} className="space-y-4">
        <AiAccessNotice />
        <Field label="What do you want to build?" required>
          <textarea
            required
            rows={6}
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            placeholder="Who is it for, what can they do with it, and what is out of scope?"
            className={textareaClasses}
          />
        </Field>
        <div>
          <p className="mb-1.5 text-caption text-ink-muted">Or start from an example:</p>
          <div className="flex flex-col items-start gap-1.5">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setPlan(example)}
                className="cursor-pointer rounded-control border border-line px-2.5 py-1 text-left text-xs text-ink hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
        <ModalActions>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isPlanning}>
            {isPlanning ? "Writing the tickets…" : "Make the tickets"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
