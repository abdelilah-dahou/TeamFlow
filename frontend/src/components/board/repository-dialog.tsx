"use client";

import { useState } from "react";
import { Globe, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { apiErrorDetail, apiFetch } from "@/lib/api";
import { safeExternalHref } from "@/lib/safe-url";
import type { Project } from "@/lib/types";

interface RepoAnswer {
  ok: boolean;
  status?: string;
  repo_name?: string;
  html_url?: string;
  error?: string;
}

const VISIBILITY = [
  { value: "public", label: "Public", icon: Globe },
  { value: "private", label: "Private", icon: Lock },
] as const;

/** Makes the project's GitHub repository, or sets up the one it has. */
export function RepositoryDialog({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(() => project.name.toLowerCase().replace(/[^a-z0-9_-]/g, "-"));
  const [org, setOrg] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [isMaking, setIsMaking] = useState(false);

  async function makeRepository(e: React.FormEvent) {
    e.preventDefault();
    setIsMaking(true);
    try {
      const res = await apiFetch<RepoAnswer>(`/projects/${project.id}/devops_create_repo/`, {
        method: "POST",
        body: {
          repo_name: name.trim() || undefined,
          org: org.trim() || undefined,
          private: visibility === "private",
          description: project.description || undefined,
        },
      });
      const url = safeExternalHref(res.html_url);
      if (res.ok && url) {
        toast.success("The GitHub repository is ready", {
          description: (
            <a href={url} target="_blank" rel="noopener noreferrer" className="break-all font-mono underline underline-offset-2">
              {res.repo_name || url}
            </a>
          ),
        });
        onDone();
      } else if (res.ok || res.status === "queued") {
        toast.info("The DevOps agent is making the repository. It appears here when it is ready.");
        onDone();
      } else {
        toast.error(res.error || "The repository could not be made");
      }
    } catch (err) {
      toast.error(apiErrorDetail(err, err instanceof Error ? err.message : "The repository could not be made"));
    } finally {
      setIsMaking(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="GitHub repository"
      description="The DevOps agent makes it in the GitHub account this workspace is connected to, and links it to this project."
    >
      <form onSubmit={makeRepository} className="space-y-4">
        <Field label="Name of the repository" required hint="Letters, numbers, hyphens and underscores.">
          <Input required value={name} onChange={(e) => setName(e.target.value)} className="font-mono" />
        </Field>
        <Field label="GitHub account or organization" hint="Leave it empty to use the connected account.">
          <Input value={org} onChange={(e) => setOrg(e.target.value)} className="font-mono" />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink">Who can see it</span>
          <Segmented label="Who can see it" options={VISIBILITY} value={visibility} onChange={setVisibility} className="flex" />
          <p className="mt-1.5 text-caption text-ink-muted">
            {visibility === "public" ? "Everybody on GitHub can read the code." : "Only people you allow on GitHub can read the code."}
          </p>
        </div>
        <p className="border-t border-line pt-4 text-xs text-ink-muted">
          It starts with a README, a .gitignore and a GitHub Actions file that checks each change.
        </p>
        <ModalActions className="pt-0">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isMaking}>
            {isMaking ? "Making it…" : project.github_repo ? "Set up the repository" : "Make the repository"}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
