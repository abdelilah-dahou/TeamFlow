"use client";

import { useMemo, useState } from "react";
import { FolderKanban, LayoutGrid, Plus, Search, Table } from "lucide-react";
import { useProjects } from "@/lib/queries";
import { useDebounce, useQueryParam } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { valueLabel } from "@/lib/utils";
import { NewProjectDialog } from "@/components/projects/new-project-dialog";
import { ProjectCard } from "@/components/projects/project-card";
import { PROJECT_STATUSES } from "@/components/projects/project-parts";
import { ProjectTable } from "@/components/projects/project-table";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadError } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import ProjectsLoading from "./loading";

const VIEWS = [
  { value: "grid", label: "Cards", icon: LayoutGrid },
  { value: "table", label: "Table", icon: Table },
] as const;

const MAY_CREATE = ["ceo", "tech_lead", "admin"];

export default function ProjectsPage() {
  const { user } = useAuth();
  const { data: projects = [], isLoading, isError, refetch } = useProjects();

  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 200);

  const canCreate = MAY_CREATE.includes(user?.role ?? "");
  // "/projects?new=1" comes from the first steps on the dashboard.
  const isAsked = useQueryParam("new") === "1";
  const [creating, setCreating] = useState<boolean | null>(null);
  const isCreating = canCreate && (creating ?? isAsked);

  const filteredProjects = useMemo(() => {
    const wanted = debouncedSearch.toLowerCase();
    return projects.filter(
      (p) =>
        (statusFilter === "all" || p.status === statusFilter) &&
        (!wanted || p.name.toLowerCase().includes(wanted) || p.description?.toLowerCase().includes(wanted))
    );
  }, [projects, statusFilter, debouncedSearch]);

  if (isLoading) return <ProjectsLoading />;
  if (isError && !projects.length) return <LoadError what="The projects" onRetry={() => void refetch()} />;

  const newProject = canCreate && (
    <Button onClick={() => setCreating(true)}>
      <Plus className="h-4 w-4" aria-hidden="true" />
      <span>New project</span>
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Projects portfolio"
        description="Every project has a board with its tickets."
        actions={newProject}
      />
      {projects.length === 0 ? (
        <NoProjects canCreate={canCreate} onCreate={() => setCreating(true)} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <Input
                type="search"
                aria-label="Search projects"
                placeholder="Search projects..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              aria-label="Status"
              boxClassName="w-auto flex-1 sm:flex-none"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              {PROJECT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {valueLabel(value)}
                </option>
              ))}
            </Select>
            <Segmented label="Show as" options={VIEWS} value={viewMode} onChange={setViewMode} className="sm:ml-auto" />
          </div>
          <p className="sr-only" role="status">
            {filteredProjects.length} of {projects.length} projects
          </p>
          {filteredProjects.length === 0 ? (
            <EmptyState icon={Search} title="No project matches" text="Change the search or the status to see others.">
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                }}
              >
                Show all projects
              </Button>
            </EmptyState>
          ) : viewMode === "grid" ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredProjects.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}
            </div>
          ) : (
            <ProjectTable projects={filteredProjects} />
          )}
        </>
      )}
      {isCreating && <NewProjectDialog onClose={() => setCreating(false)} />}
    </>
  );
}

function NoProjects({ canCreate, onCreate }: { canCreate: boolean; onCreate: () => void }) {
  return (
    <EmptyState
      icon={FolderKanban}
      title="No projects yet"
      text={
        canCreate
          ? "A project is a board for one thing you are building. Make the first one, then write what has to be done as tickets."
          : "An owner or admin of this workspace makes the projects and adds you to them. Ask them to add you."
      }
    >
      {canCreate && <Button onClick={onCreate}>Make the first project</Button>}
    </EmptyState>
  );
}
