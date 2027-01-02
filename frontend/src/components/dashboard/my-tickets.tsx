import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Panel } from "@/components/ui/card";
import type { Task } from "@/lib/types";
import { PriorityMark, shortDay, TaskStatusDot } from "@/lib/ui";
import { cn } from "@/lib/utils";

const isLate = (task: Task) => Boolean(task.due_date && new Date(`${task.due_date}T23:59:59`) < new Date());

/** The open tickets of the person who looks, as links to them. */
export function MyTickets({ tickets }: { tickets: Task[] }) {
  return (
    <Panel title="Your tickets" aside={<span className="text-xs text-ink-muted">{tickets.length} open</span>}>
      {tickets.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Nothing is waiting for you. Take a ticket on a{" "}
          <Link href="/projects" className="font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
            project board
          </Link>
          : open it and choose yourself under &quot;Assignee&quot;.
        </p>
      ) : (
        <ul className="-mx-2 divide-y divide-line">
          {tickets.slice(0, 6).map((task) => (
            <li key={task.id}>
              <Link
                href={`/projects/${task.project}?task=${task.id}`}
                className="block rounded-control px-2 py-3 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="block text-sm font-semibold text-ink">{task.title}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-muted">
                  <TaskStatusDot status={task.status} />
                  <PriorityMark priority={task.priority || "medium"} />
                  {task.due_date && (
                    <span className={cn("inline-flex items-center gap-1", isLate(task) && "font-semibold text-red-text")}>
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                      {isLate(task) ? "Was due" : "Due"} {shortDay(task.due_date)}
                    </span>
                  )}
                  <span className="truncate">{task.project_name}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
