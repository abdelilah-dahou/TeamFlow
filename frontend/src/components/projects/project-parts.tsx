import { ExternalLink, FolderGit2 } from "lucide-react";
import { safeExternalHref } from "@/lib/safe-url";
import type { ProjectStatus } from "@/lib/types";
import { StatusDot } from "@/lib/ui";
import { cn, valueLabel } from "@/lib/utils";

const DOTS: Record<ProjectStatus, string> = {
  active: "bg-info-text",
  on_hold: "bg-warning-text",
  completed: "bg-success-text",
  archived: "bg-line-strong",
};

export const PROJECT_STATUSES = Object.keys(DOTS) as ProjectStatus[];

export function ProjectStatusDot({ status }: { status: ProjectStatus }) {
  return <StatusDot dot={DOTS[status] ?? DOTS.active}>{valueLabel(status)}</StatusDot>;
}

/** The project's place on GitHub. `repo` is "owner/name". */
export function RepositoryLink({ repo, className }: { repo: string; className?: string }) {
  return (
    <a
      href={safeExternalHref(`https://github.com/${repo}`) ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      title={`${repo} on GitHub, in a new tab`}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-sm text-caption text-ink-muted hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11",
        className
      )}
    >
      <FolderGit2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate font-mono">{repo}</span>
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  );
}

export const ticketCount = (count = 0): string => `${count} ${count === 1 ? "ticket" : "tickets"}`;
