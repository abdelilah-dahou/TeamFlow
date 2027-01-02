"use client";

import { useState } from "react";
import { RepositoryNotice } from "@/components/RepositoryNotice";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { useRollbackDeploymentMutation, useTriggerDeploymentMutation } from "@/lib/queries";
import type { Deployment, Project } from "@/lib/types";

/** Sends a branch of a project to staging or production. */
export function NewDeploymentDialog({ projects, onClose }: { projects: Project[]; onClose: () => void }) {
  const trigger = useTriggerDeploymentMutation();
  const [projectId, setProjectId] = useState<number | "">(projects[0]?.id ?? "");
  const [environment, setEnvironment] = useState<"staging" | "production">("staging");
  const [branch, setBranch] = useState("main");
  const needsRepository = projects.some((p) => p.id === projectId && !p.github_repo);

  async function deploy(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId) return;
    try {
      await trigger.mutateAsync({ project: projectId, environment, branch });
      onClose();
    } catch {
      // The mutation already reported the error.
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="New deployment" description="Sends a version of a project to the place where people use it." maxWidth="md">
      <form onSubmit={deploy} className="space-y-4">
        <Field label="Project" required>
          <Select required value={projectId} onChange={(e) => setProjectId(Number(e.target.value))}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        {needsRepository && (
          <RepositoryNotice>This project has no GitHub repository, so there is nothing to deploy yet.</RepositoryNotice>
        )}
        <Field
          label="Where to"
          required
          hint={
            environment === "production"
              ? "The people who use this project get it. Make sure its tickets have passed QA."
              : "A place to try it out before the people who use it get it."
          }
        >
          <Select value={environment} onChange={(e) => setEnvironment(e.target.value as "staging" | "production")}>
            <option value="staging">Staging</option>
            <option value="production">Production</option>
          </Select>
        </Field>
        <Field label="Git branch" required>
          <Input required value={branch} onChange={(e) => setBranch(e.target.value)} className="font-mono" />
        </Field>
        <ModalActions>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={trigger.isPending} disabled={needsRepository || !projectId}>
            Deploy to {environment}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

const nameOf = (d: Deployment): string => `${d.project_name || `Project ${d.project}`}, ${d.environment}`;

/** Asks once before an older version replaces the one that runs now. */
export function RollBackDialog({ deployment, onClose }: { deployment: Deployment; onClose: () => void }) {
  const rollback = useRollbackDeploymentMutation();
  async function rollBack() {
    try {
      await rollback.mutateAsync(deployment.id);
      onClose();
    } catch {
      // The mutation already reported the error.
    }
  }
  return (
    <Modal isOpen onClose={onClose} title="Put this version back?" description={nameOf(deployment)} maxWidth="md">
      <p className="text-sm text-ink">
        Version <span className="font-mono">{deployment.commit_sha.slice(0, 7)}</span> replaces the one that runs there now.
      </p>
      <ModalActions>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={rollBack} isLoading={rollback.isPending}>
          Roll back
        </Button>
      </ModalActions>
    </Modal>
  );
}

/** What the deployment wrote while it ran. */
export function LogsDialog({ deployment, onClose }: { deployment: Deployment; onClose: () => void }) {
  return (
    <Modal isOpen onClose={onClose} title="Deployment log" description={nameOf(deployment)} maxWidth="3xl">
      <pre className="min-h-24 overflow-x-auto whitespace-pre-wrap break-words rounded-control border border-line bg-surface-sunken p-4 font-mono text-caption text-ink">
        {deployment.logs || "Nothing was written yet."}
      </pre>
      {Boolean(deployment.duration_seconds) && <p className="mt-3 text-xs text-ink-muted">It took {deployment.duration_seconds} seconds.</p>}
    </Modal>
  );
}
