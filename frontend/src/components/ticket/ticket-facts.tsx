import { ExternalLink, GitPullRequest } from "lucide-react";
import { Select } from "@/components/ui/select";
import { canBeAssigned } from "@/lib/custom-agents";
import { safeExternalHref } from "@/lib/safe-url";
import type { Priority, Task, User } from "@/lib/types";
import { PRIORITY_STYLES, shortDay } from "@/lib/ui";
import { PRIORITIES } from "@/components/board/board-filters";

/** Who does it, how urgent it is, when it is due and where its code is. */
export function TicketFacts({ ticket, people, onChange }: { ticket: Task; people: User[]; onChange: (patch: Partial<Task>) => void }) {
  const pullRequest = safeExternalHref(ticket.pr_url);
  return (
    <dl className="grid gap-x-4 gap-y-3 min-[420px]:grid-cols-2">
      <Fact name="Assignee">
        <Select
          aria-label="Assignee"
          value={ticket.assignee || ""}
          onChange={(e) => onChange({ assignee: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Nobody yet</option>
          {people.map((m) => (
            <option key={m.id} value={m.id} disabled={!canBeAssigned(m)}>
              {m.name || m.email}
            </option>
          ))}
        </Select>
      </Fact>
      <Fact name="Priority">
        <Select aria-label="Priority" value={ticket.priority} onChange={(e) => onChange({ priority: e.target.value as Priority })}>
          {PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {PRIORITY_STYLES[priority].label}
            </option>
          ))}
        </Select>
      </Fact>
      {ticket.due_date && (
        <Fact name="Due date">
          <span className="text-sm text-ink">{shortDay(ticket.due_date)}</span>
        </Fact>
      )}
      {pullRequest && (
        <Fact name="Pull request">
          <a
            href={pullRequest}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-sm text-sm font-semibold text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
          >
            <GitPullRequest className="h-4 w-4" aria-hidden="true" />
            <span>Open on GitHub</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </Fact>
      )}
    </dl>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="mb-1 text-caption text-ink-muted">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
