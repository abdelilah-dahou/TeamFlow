import Link from "next/link";
import { ProgressTrack } from "@/components/ui/track";
import type { Project } from "@/lib/types";
import { Avatar } from "@/lib/ui";
import { ProjectStatusDot, RepositoryLink } from "./project-parts";
import { PulseLink } from "./project-card";

/** The same projects in rows, to compare many at once. Scrolls sideways inside itself on a phone. */
export function ProjectTable({ projects }: { projects: Project[] }) {
  return (
    <div className="overflow-x-auto rounded-card border border-line bg-surface" tabIndex={0} role="region" aria-label="Projects as a table">
      <table className="w-full min-w-[760px] text-left text-xs">
        <thead className="border-b border-line">
          <tr>
            {["Project", "Status", "Progress", "Owner"].map((name) => (
              <th key={name} scope="col" className="px-4 py-3">
                {name}
              </th>
            ))}
            <th scope="col" className="px-4 py-3 text-right">Tickets</th>
            <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {projects.map((project) => {
            const progress = project.progress_percentage ?? 0;
            const owner = project.owner_detail;
            return (
              <tr key={project.id} className="hover:bg-surface-raised">
                <td className="max-w-xs px-4 py-3">
                  <Link href={`/projects/${project.id}`} className="text-sm font-semibold text-ink hover:underline">
                    {project.name}
                  </Link>
                  {project.github_repo && (
                    <div>
                      <RepositoryLink repo={project.github_repo} />
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <ProjectStatusDot status={project.status} />
                </td>
                <td className="w-48 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ProgressTrack className="flex-1" value={progress} label={`Progress of ${project.name}`} />
                    <span className="w-9 text-right tabular-nums text-ink-muted">{progress}%</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  {owner ? (
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Avatar name={owner.name} email={owner.email} size={22} isAi={owner.is_ai_agent} />
                      {owner.name}
                    </span>
                  ) : (
                    <span className="text-ink-muted">No owner</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{project.task_count ?? 0}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <PulseLink projectId={project.id} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
