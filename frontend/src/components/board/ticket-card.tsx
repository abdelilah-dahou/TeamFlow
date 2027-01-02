import { GitPullRequest, MessageSquare, Undo2 } from "lucide-react";
import type { Task } from "@/lib/types";
import { Avatar, PriorityMark, shortDay, TaskTypeMark } from "@/lib/ui";
import { cn } from "@/lib/utils";

interface TicketCardProps {
  ticket: Task;
  onOpen: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

/** One ticket on the board. Open it to read it, or drag it to another stage. */
export function TicketCard({ ticket, onOpen, onDragStart, onDragEnd }: TicketCardProps) {
  const who = ticket.assignee_detail;
  const comments = ticket.comments?.length ?? 0;
  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        "relative rounded-card border bg-surface p-3 transition-colors hover:border-line-strong",
        ticket.qa_rejected ? "border-red-line" : "border-line"
      )}
    >
      <h3 className="font-sans text-xs font-semibold leading-5 text-ink">
        <button
          type="button"
          onClick={onOpen}
          className="line-clamp-3 w-full cursor-pointer break-words text-left after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus"
        >
          {ticket.title}
        </button>
      </h3>
      {ticket.qa_rejected && (
        <p className="mt-1.5 flex items-center gap-1.5 text-caption font-semibold text-red-text">
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          Sent back by QA
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <TaskTypeMark type={ticket.task_type || "task"} />
        <PriorityMark priority={ticket.priority || "medium"} />
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-caption text-ink-muted">
        {who ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <Avatar name={who.name} email={who.email} size={20} isAi={who.is_ai_agent} />
            <span className="truncate">{who.name.split(" ")[0]}</span>
          </span>
        ) : (
          <span>Nobody yet</span>
        )}
        <span className="flex shrink-0 items-center gap-2">
          {ticket.due_date && ticket.status !== "done" && <span title="Due date">{shortDay(ticket.due_date)}</span>}
          {ticket.pr_url && (
            <span title="Has a pull request">
              <GitPullRequest className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">Has a pull request</span>
            </span>
          )}
          {comments > 0 && (
            <span className="flex items-center gap-1" title={`${comments} ${comments === 1 ? "comment" : "comments"}`}>
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              {comments}
              <span className="sr-only">{comments === 1 ? "comment" : "comments"}</span>
            </span>
          )}
        </span>
      </div>
    </article>
  );
}
