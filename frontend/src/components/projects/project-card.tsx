import Link from "next/link";
import { Timer } from "lucide-react";
import { ProgressTrack } from "@/components/ui/track";
import type { Project } from "@/lib/types";
import { Avatar } from "@/lib/ui";
import { ProjectStatusDot, RepositoryLink, ticketCount } from "./project-parts";

/** One project. The whole card opens its board; the two smaller links in it stay their own. */
export function ProjectCard({ project }: { project: Project }) {
  const progress = project.progress_percentage ?? 0;
  const owner = project.owner_detail;
  return (
    <article className="relative flex flex-col rounded-card border border-line bg-surface p-5 transition-colors focus-within:border-line-strong hover:border-line-strong">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-lg font-bold">
          <Link
            href={`/projects/${project.id}`}
            className="break-words after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus"
          >
            {project.name}
          </Link>
        </h2>
        <ProjectStatusDot status={project.status} />
      </div>
      <p className="mt-1 line-clamp-2 text-sm md:min-h-11 text-ink-muted">{project.description || "No description yet."}</p>
      <div className="mt-2 md:min-h-5">{project.github_repo && <RepositoryLink repo={project.github_repo} className="relative z-10" />}</div>

      <div className="mt-auto pt-4">
        <ProgressTrack value={progress} label={`Progress of ${project.name}`} />
        <div className="mt-1 flex justify-between text-caption text-ink-muted">
          <span>{ticketCount(project.task_count)}</span>
          <span className="tabular-nums">{progress}% done</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
          {owner ? (
            <span className="flex min-w-0 items-center gap-2 text-caption text-ink-muted">
              <Avatar name={owner.name} email={owner.email} size={22} isAi={owner.is_ai_agent} />
              <span className="truncate">{owner.name}</span>
            </span>
          ) : (
            <span className="text-caption text-ink-muted">No owner</span>
          )}
          <PulseLink projectId={project.id} />
        </div>
      </div>
    </article>
  );
}

/** Plans a day from the tickets of this project. */
export function PulseLink({ projectId }: { projectId: number }) {
  return (
    <Link
      href={`/pulse?project=${projectId}`}
      title="Plan your day from this project's tickets"
      className="relative z-10 inline-flex items-center gap-1.5 rounded-sm px-1 text-caption font-semibold text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11 pointer-coarse:px-2"
    >
      <Timer className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
      Plan in Pulse
    </Link>
  );
}
