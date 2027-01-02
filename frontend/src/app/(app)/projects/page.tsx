"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useProjects, useCreateProjectMutation } from "@/lib/queries";
import { useDebounce } from "@/lib/hooks";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { useAuth } from "@/lib/auth";
import { safeExternalHref } from "@/lib/safe-url";
import { apiFetch } from "@/lib/api";
import { toast } from "sonner";
import ProjectsLoading from "./loading";
import type { ProjectStatus } from "@/lib/types";
import { Avatar, Badge } from "@/lib/ui";
import {
  LayoutGrid,
  Table,
  Plus,
  FolderKanban,
  X,
  Search,
  FolderGit2,
  ExternalLink,
  Timer,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn, valueLabel } from "@/lib/utils";

const STATUS_STYLES: Record<ProjectStatus, string> = {
  active: "bg-success-soft text-success-text border-success-text/35",
  on_hold: "bg-warning-soft text-warning-text border-warning-text/35",
  completed: "bg-success-soft text-success-text border-success-text/35",
  archived: "bg-surface-raised text-ink-muted border-line",
};

export default function ProjectsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { data: projects = [], isLoading } = useProjects();
  const createMutation = useCreateProjectMutation();

  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 200);

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [autoCreateGitHub, setAutoCreateGitHub] = useState(true);

  const canCreate =
    user?.role === "ceo" ||
    user?.role === "tech_lead" ||
    user?.role === "admin";

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const created = await createMutation.mutateAsync({ name, description, status });
      const createdId = created?.id;
      if (agentRunsAreOn() && autoCreateGitHub && createdId) {
        toast.info("DevOps agent is provisioning GitHub repository in the background...");
        apiFetch<{ ok: boolean; repo_name?: string; html_url?: string }>(
          `/projects/${createdId}/devops_create_repo/`,
          { method: "POST", body: { private: false } }
        )
          .then((res) => {
            if (res.ok && res.html_url) {
              toast.success(
                <div className="flex flex-col gap-1">
                  <span className="font-bold text-on-red">DevOps agent provisioned GitHub repo</span>
                  <a
                    href={safeExternalHref(res.html_url) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-info-text hover:underline inline-flex items-center gap-1 font-mono"
                  >
                    {res.repo_name || res.html_url}
                    <ExternalLink className="h-3.5 w-3.5 inline" />
                  </a>
                </div>
              );
            }
          })
          .catch((err) => {
            console.error("DevOps auto-repo creation error:", err);
          });
      }
      setName("");
      setDescription("");
      setCreating(false);
    } catch {
      // Error handled in mutation toast
    }
  }

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchStatus = statusFilter === "all" || p.status === statusFilter;
      const matchSearch =
        !debouncedSearch ||
        p.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        p.description?.toLowerCase().includes(debouncedSearch.toLowerCase());
      return matchStatus && matchSearch;
    });
  }, [projects, statusFilter, debouncedSearch]);

  if (isLoading) {
    return <ProjectsLoading />;
  }


  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Projects Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6 transition-colors">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">
            Projects portfolio
          </h1>
          <p className="text-xs text-ink-muted mt-1">
            Track initiatives, sprint deliverables, and team task boards.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* View mode toggle */}
          <div className="flex rounded-control bg-surface-raised border border-line p-1">
            <button
              onClick={() => setViewMode("grid")}
              className={`rounded-control px-3 py-1.5 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === "grid" ? "bg-surface-raised text-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Grid</span>
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`rounded-control px-3 py-1.5 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === "table" ? "bg-surface-raised text-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Table className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>

          {canCreate && (
            <button
              onClick={() => setCreating((c) => !c)}
              className={buttonVariants()}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{creating ? "Cancel" : "New project"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted" />
            <input
              type="text"
              placeholder="Search projects..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="rounded-control border border-line-strong bg-surface pl-9 pr-3 py-1.5 text-xs text-ink placeholder-ink-muted focus:outline-none focus:border-focus"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={cn(fieldClasses, "w-auto")}
          >
            <option value="all">All project statuses</option>
            <option value="active">Active</option>
            <option value="on_hold">On hold</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <span className="text-xs text-ink-muted font-medium">
          Showing {filteredProjects.length} of {projects.length} projects
        </span>
      </div>


      {/* Create Project Form Modal */}
      {creating && (
        <form
          onSubmit={createProject}
          className="space-y-4 rounded-card border border-line bg-surface p-6 shadow-float animate-in fade-in duration-150 transition-colors"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-ink text-sm">Create new project</h3>
            <button type="button" onClick={() => setCreating(false)} className="text-ink-muted hover:text-ink-muted cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Project name *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Next-gen mobile app"
              required
              className={fieldClasses}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Goals, target deliverables, tech scope..."
              rows={2}
              className={cn(fieldClasses, "h-auto py-2")}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              className={fieldClasses}
            >
              <option value="active">Active</option>
              <option value="on_hold">On hold</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {agentRunsAreOn() && (
            <div className="rounded-control border border-info-text/35 bg-info-soft p-3">
              <label className="flex items-center gap-2 text-xs font-bold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreateGitHub}
                  onChange={(e) => setAutoCreateGitHub(e.target.checked)}
                  className="h-4 w-4 shrink-0 cursor-pointer accent-red"
                />
                <span className="flex items-center gap-1.5">
                  <FolderGit2 className="h-3.5 w-3.5 text-ink-muted" />
                  <span>DevOps agent: automatically provision & link GitHub repository</span>
                </span>
              </label>
              <p className="text-caption text-ink-muted mt-1 ml-6">
                DevOps will create a remote repository under the selected GitHub organization or user and link it to this project.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className={buttonVariants({ variant: "ghost" })}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={buttonVariants()}
            >
              Create project
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="type-overline flex h-48 items-center justify-center text-ink-muted">
          Loading projects…
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="rounded-card border border-dashed border-line p-12 text-center text-ink-muted bg-surface space-y-2">
          <FolderKanban className="h-8 w-8 text-ink-muted mx-auto" />
          <p className="text-xs">No projects matching your criteria.</p>
        </div>
      ) : viewMode === "grid" ? (
        /* Grid Mode */
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredProjects.map((p) => {
            const progress = p.progress_percentage ?? 0;
            return (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="rounded-card border border-line bg-surface p-5 transition hover:border-line-strong hover:-translate-y-0.5 flex flex-col justify-between"
              >
                <div>
                  <div className="mb-2.5 flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-ink text-base hover:text-ink transition">
                        {p.name}
                      </h3>
                      {p.github_repo && (
                        <div className="mt-1">
                          <span
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              window.open(`https://github.com/${p.github_repo}`, "_blank", "noopener,noreferrer");
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-raised border border-line hover:border-line-strong text-caption font-bold text-ink-muted hover:text-ink transition font-mono cursor-pointer"
                            title="Open GitHub repository in new tab"
                          >
                            <FolderGit2 className="h-3.5 w-3.5 text-ink-muted" />
                            <span>{p.github_repo}</span>
                            <ExternalLink className="h-3.5 w-3.5 text-ink-muted" />
                          </span>
                        </div>
                      )}
                    </div>
                    <Badge className={STATUS_STYLES[p.status] || STATUS_STYLES.active}>
                      {valueLabel(p.status)}
                    </Badge>
                  </div>
                  <p className="mb-4 line-clamp-2 text-xs text-ink-muted leading-relaxed">
                    {p.description || "No description provided."}
                  </p>
                </div>

                <div className="space-y-3 pt-3 border-t border-line">
                  {/* Progress bar */}
                  <div>
                    <div className="flex justify-between text-caption font-bold text-ink-muted mb-1">
                      <span>Progress</span>
                      <span className="font-mono text-ink">{progress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                      <div
                        className="h-full rounded-full bg-red-hover transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      ></div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <div className="flex items-center gap-1.5">
                      {p.owner_detail && (
                        <>
                          <Avatar name={p.owner_detail.name} email={p.owner_detail.email} size={20} />
                          <span className="text-caption font-semibold text-ink">
                            {p.owner_detail.name.split(" ")[0]}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          router.push(`/pulse?project=${p.id}`);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-raised border border-line hover:border-line-strong text-caption font-bold text-ink transition cursor-pointer"
                        title="Open in Pulse execution cockpit"
                      >
                        <Timer className="h-3.5 w-3.5 text-ink-muted" />
                        Pulse
                      </button>
                      <Badge className="bg-surface-raised text-ink-muted border-line font-semibold">
                        {p.task_count ?? 0} tickets
                      </Badge>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        /* Table Mode */
        <div className="rounded-card border border-line bg-surface overflow-hidden transition-colors">
          <table className="w-full text-left text-xs">
            <thead className="bg-bg border-b border-line text-ink-muted font-bold text-caption">
              <tr>
                <th className="px-5 py-3.5">Project name</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Progress</th>
                <th className="px-5 py-3.5">Owner</th>
                <th className="px-5 py-3.5 text-right">Tickets</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredProjects.map((p) => {
                const progress = p.progress_percentage ?? 0;
                return (
                  <tr key={p.id} className="hover:bg-surface-raised transition">
                    <td className="px-5 py-4">
                      <Link href={`/projects/${p.id}`} className="font-bold text-ink hover:text-ink">
                        {p.name}
                      </Link>
                      {p.github_repo && (
                        <div className="mt-0.5">
                          <a
                            href={safeExternalHref(`https://github.com/${p.github_repo}`) ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-caption text-info-text hover:underline font-mono"
                            title="Open GitHub repository"
                          >
                            <FolderGit2 className="h-3.5 w-3.5 inline" />
                            <span>{p.github_repo}</span>
                            <ExternalLink className="h-3.5 w-3.5 inline" />
                          </a>
                        </div>
                      )}
                      <p className="text-ink-muted text-caption truncate max-w-xs">{p.description}</p>
                    </td>
                    <td className="px-5 py-4">
                      <Badge className={STATUS_STYLES[p.status]}>{valueLabel(p.status)}</Badge>
                    </td>
                    <td className="px-5 py-4 w-48">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
                          <div className="h-full rounded-full bg-red-hover" style={{ width: `${progress}%` }}></div>
                        </div>
                        <span className="font-mono font-semibold text-ink text-caption w-8 text-right">{progress}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      {p.owner_detail ? (
                        <div className="flex items-center gap-2">
                          <Avatar name={p.owner_detail.name} email={p.owner_detail.email} size={22} />
                          <span className="font-medium text-ink">{p.owner_detail.name}</span>
                        </div>
                      ) : (
                        <span className="text-ink-muted italic">Unassigned</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right font-bold text-ink">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/pulse?project=${p.id}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-surface-raised border border-line hover:border-line-strong text-caption font-bold text-ink transition"
                          title="Open project in Pulse cockpit"
                        >
                          <Timer className="h-3.5 w-3.5 text-ink-muted" />
                          Pulse
                        </Link>
                        <span className="min-w-[20px] text-right">
                          {p.task_count ?? 0}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
