"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, textareaClasses } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiFetch } from "@/lib/api";
import { useCreateProjectMutation } from "@/lib/queries";
import { safeExternalHref } from "@/lib/safe-url";
import type { ProjectStatus } from "@/lib/types";
import { valueLabel } from "@/lib/utils";
import { PROJECT_STATUSES } from "./project-parts";

/** Goes on after the dialog is closed; a message tells when the repository is there. */
function makeRepository(projectId: number) {
  toast.info("The DevOps agent is making the GitHub repository. You can go on working.");
  apiFetch<{ ok: boolean; repo_name?: string; html_url?: string }>(`/projects/${projectId}/devops_create_repo/`, {
    method: "POST",
    body: { private: false },
  })
    .then((res) => {
      if (!res.ok || !res.html_url) return;
      toast.success("The GitHub repository is ready", {
        description: (
          <a
            href={safeExternalHref(res.html_url) ?? undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all font-mono underline underline-offset-2"
          >
            {res.repo_name || res.html_url}
          </a>
        ),
      });
    })
    .catch((err) => {
      console.error("DevOps auto-repo creation error:", err);
    });
}

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const createMutation = useCreateProjectMutation();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [autoCreateGitHub, setAutoCreateGitHub] = useState(true);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const created = await createMutation.mutateAsync({ name, description, status });
      if (autoCreateGitHub && created?.id) makeRepository(created.id);
      onClose();
    } catch {
      // The mutation already reported the error.
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="New project" description="You get a board with five stages. Tickets come next.">
      <form onSubmit={createProject} className="space-y-4">
        <Field label="Name" required>
          <Input autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Next-gen mobile app" />
        </Field>
        <Field label="Description" hint="One or two sentences. People and agents read it before they start.">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={textareaClasses} />
        </Field>
        <Field label="Status">
          <Select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
            {PROJECT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {valueLabel(value)}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex cursor-pointer items-start gap-3 rounded-control border border-line bg-bg p-3">
          <input
            type="checkbox"
            checked={autoCreateGitHub}
            onChange={(e) => setAutoCreateGitHub(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-red"
          />
          <span className="text-xs">
            <span className="block font-semibold text-ink">DevOps agent: automatically provision & link GitHub repository</span>
            <span className="block text-ink-muted">
              Makes a public repository in the GitHub account this workspace is connected to. Without a connection, leave it off.
            </span>
          </span>
        </label>
        <ModalActions>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={createMutation.isPending}>
            Create project
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
