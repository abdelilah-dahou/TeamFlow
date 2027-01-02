import { Select } from "@/components/ui/select";
import { yearsToShow, type ContributionFilters as Filters } from "@/lib/contributions";
import { useProjects } from "@/lib/queries";
import { KIND_KEYS, KINDS } from "./kinds";

export function ContributionFilters({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  const { data: projects = [] } = useProjects();
  const change = (name: keyof Filters) => (event: React.ChangeEvent<HTMLSelectElement>) =>
    onChange({ ...filters, [name]: event.target.value } as Filters);

  return (
    <div role="group" aria-label="Filters" className="grid grid-cols-1 gap-3 sm:max-w-2xl sm:grid-cols-3">
      <Select aria-label="Period" value={filters.year} onChange={change("year")}>
        <option value="">Last 12 months</option>
        {yearsToShow().map((year) => (
          <option key={year}>{year}</option>
        ))}
      </Select>
      <Select aria-label="Project" value={filters.project} onChange={change("project")}>
        <option value="">All projects</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </Select>
      <Select aria-label="Kind of work" value={filters.kind} onChange={change("kind")}>
        <option value="">All kinds of work</option>
        {KIND_KEYS.map((kind) => (
          <option key={kind} value={kind}>
            {KINDS[kind].many}
          </option>
        ))}
      </Select>
    </div>
  );
}
