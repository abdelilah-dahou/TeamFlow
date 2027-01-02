import { BrandMark } from "@/components/Wordmark";
import type { Task } from "@/lib/types";
import { STAGES } from "@/lib/ui";
import { cn } from "@/lib/utils";

/** All tickets of the workspace on the line every ticket follows. The red square is where somebody's own are. */
export function FlowOverview({ tasks, userId }: { tasks: Task[]; userId?: number }) {
  const last = STAGES.length - 1;
  const hasOwn = tasks.some((task) => task.assignee === userId && task.status !== "done");
  return (
    <section aria-labelledby="flow" className="rounded-card border border-line bg-surface px-3 pb-4 pt-4 sm:px-6 sm:pb-5 sm:pt-5">
      <h2 id="flow" className="px-1 text-lg font-bold sm:px-0">
        Where the tickets are
      </h2>
      <ol className="mt-4 flex">
        {STAGES.map(({ value: status, label }, index) => {
          const here = tasks.filter((task) => task.status === status);
          const own = status !== "done" && here.some((task) => task.assignee === userId);
          return (
            <li key={status} className="min-w-0 flex-1 text-center">
              <span className={cn("type-numeric block", here.length ? "text-ink" : "text-ink-muted")}>{here.length}</span>
              <span className="relative my-2 flex h-4 items-center justify-center" aria-hidden="true">
                <span className={cn("absolute h-0.5 bg-line-strong/60", index === 0 ? "left-1/2" : "left-0", index === last ? "right-1/2" : "right-0")} />
                {own ? (
                  <BrandMark className="relative h-3 w-3 ring-4 ring-surface" />
                ) : (
                  <span className={cn("relative h-2.5 w-2.5 rounded-full ring-4 ring-surface", here.length ? "bg-ink" : "bg-line-strong")} />
                )}
              </span>
              <span className="block text-caption font-medium text-ink-muted">
                {label}
                {own && <span className="sr-only">, with tickets of yours</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {hasOwn && (
        <p className="mt-4 flex items-center gap-2 px-1 text-caption text-ink-muted sm:px-0">
          <BrandMark className="h-2 w-2" />
          Tickets of yours are here
        </p>
      )}
    </section>
  );
}
