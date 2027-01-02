import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { Priority, TaskType, User } from "@/lib/types";
import { PRIORITY_STYLES, TASK_TYPE_STYLES } from "@/lib/ui";

export const PRIORITIES = Object.keys(PRIORITY_STYLES) as Priority[];
export const TASK_TYPES = Object.keys(TASK_TYPE_STYLES) as TaskType[];

export interface BoardFilter {
  search: string;
  assignee: string;
  priority: string;
  type: string;
}

export const NO_FILTER: BoardFilter = { search: "", assignee: "all", priority: "all", type: "all" };

interface BoardFiltersProps {
  value: BoardFilter;
  onChange: (value: BoardFilter) => void;
  people: User[];
}

/** Finds tickets on the board by words, person, priority and type. */
export function BoardFilters({ value, onChange, people }: BoardFiltersProps) {
  const set = (part: Partial<BoardFilter>) => onChange({ ...value, ...part });
  const isFiltered = Object.entries(NO_FILTER).some(([key, none]) => value[key as keyof BoardFilter] !== none);
  const choice = "min-w-0 flex-1 md:w-40 md:flex-none";
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <div className="relative w-full md:w-60">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Search tickets by title"
          placeholder="Search tickets by title..."
          value={value.search}
          onChange={(e) => set({ search: e.target.value })}
          className="pl-9"
        />
      </div>
      <Select aria-label="Assignee" boxClassName={choice} value={value.assignee} onChange={(e) => set({ assignee: e.target.value })}>
        <option value="all">Person</option>
        {people.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name || m.email}
          </option>
        ))}
      </Select>
      <Select aria-label="Priority" boxClassName={choice} value={value.priority} onChange={(e) => set({ priority: e.target.value })}>
        <option value="all">Priority</option>
        {PRIORITIES.map((priority) => (
          <option key={priority} value={priority}>
            {PRIORITY_STYLES[priority].label}
          </option>
        ))}
      </Select>
      <Select aria-label="Type" boxClassName={choice} value={value.type} onChange={(e) => set({ type: e.target.value })}>
        <option value="all">Type</option>
        {TASK_TYPES.map((type) => (
          <option key={type} value={type}>
            {TASK_TYPE_STYLES[type].label}
          </option>
        ))}
      </Select>
      {isFiltered && (
        <Button variant="ghost" onClick={() => onChange(NO_FILTER)}>
          Clear filters
        </Button>
      )}
    </div>
  );
}
