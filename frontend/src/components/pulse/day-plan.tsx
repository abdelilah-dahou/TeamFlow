import Link from "next/link";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PulsePlanItem, PulseTimeBlock } from "@/lib/types";
import { PriorityMark, shortDay, TaskStatusDot } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { BLOCKS } from "./format";

interface DayPlanProps {
  plans: Record<PulseTimeBlock, PulsePlanItem[]>;
  /** The part of the day it is now. */
  now: PulseTimeBlock | null;
  /** The plan item the clock runs for. */
  inFocus?: number | null;
  isBusy: boolean;
  onAdd: (block: PulseTimeBlock) => void;
  onComplete: (item: PulsePlanItem) => void;
  onRemove: (item: PulsePlanItem) => void;
}

/** The day in three parts, each with the tickets planned for it. */
export function DayPlan({ plans, now, inFocus, isBusy, onAdd, onComplete, onRemove }: DayPlanProps) {
  return (
    <div className="divide-y divide-line rounded-card border border-line bg-surface">
      {BLOCKS.map(({ id, label }) => (
        <section key={id} aria-label={label} className="px-4 py-4 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2.5 text-lg font-bold">
              {label}
              {now === id && (
                <span className="flex items-center gap-1.5 font-sans text-caption font-medium text-ink-muted">
                  <span className="h-2 w-2 rotate-45 rounded-xs bg-red" aria-hidden="true" />
                  Now
                </span>
              )}
            </h2>
            <Button variant="ghost" size="sm" aria-label={`Add a ticket to the ${id}`} onClick={() => onAdd(id)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </Button>
          </div>
          {plans[id].length === 0 ? (
            <p className="text-xs text-ink-muted">Nothing planned.</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {plans[id].map((item) => (
                <PlanRow
                  key={item.id}
                  item={item}
                  inFocus={inFocus === item.id}
                  isBusy={isBusy}
                  onComplete={() => onComplete(item)}
                  onRemove={() => onRemove(item)}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

interface PlanRowProps {
  item: PulsePlanItem;
  inFocus: boolean;
  isBusy: boolean;
  onComplete: () => void;
  onRemove: () => void;
}

function PlanRow({ item, inFocus, isBusy, onComplete, onRemove }: PlanRowProps) {
  const done = item.task_status === "done";
  return (
    <li className="flex items-start gap-1 py-2.5">
      <button
        type="button"
        aria-label={done ? `${item.task_title} is done` : `Mark ${item.task_title} as done`}
        title={done || item.can_complete_task ? undefined : "This ticket has to pass QA first"}
        disabled={done || !item.can_complete_task || isBusy}
        onClick={onComplete}
        className="group -ml-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <span
          className={cn(
            "flex h-5 w-5 items-center justify-center rounded-sm border",
            done ? "border-success-text bg-success-soft text-success-text" : "border-line-strong text-transparent group-enabled:group-hover:text-ink-muted group-disabled:border-line"
          )}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>
      <div className="min-w-0 flex-1 pt-1.5">
        <Link
          href={`/projects/${item.project_id}?task=${item.task}`}
          className={cn("text-sm font-semibold hover:underline", done ? "text-ink-muted line-through" : "text-ink")}
        >
          {item.task_title}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
          {inFocus && <span className="font-semibold text-ink">The clock runs for this</span>}
          <TaskStatusDot status={item.task_status} />
          <PriorityMark priority={item.task_priority} />
          {item.due_date && !done && <span>Due {shortDay(item.due_date)}</span>}
          <span>{item.project_name}</span>
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="text-ink-muted"
        aria-label={`Take ${item.task_title} out of the day`}
        title="Take it out of the day"
        disabled={isBusy}
        onClick={onRemove}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  );
}
