import Link from "next/link";
import { Check, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PulseDashboard } from "@/lib/types";
import { formatDuration, formatFocusTotal } from "./format";

interface FocusClockProps {
  day: PulseDashboard;
  elapsed: number;
  isBusy: boolean;
  /** Starts, pauses or goes on, whichever comes next. */
  onControl: () => void;
  onFinish: () => void;
}

/** What you work on now, with its clock, and how the day goes. */
export function FocusClock({ day, elapsed, isBusy, onControl, onFinish }: FocusClockProps) {
  const session = day.current_session;
  const isActive = session?.status === "active";
  const next = day.plan_items.find((item) => item.task_status !== "done");
  const label = isActive ? "Pause" : session ? "Go on" : "Start the clock";
  return (
    <section aria-label="Work now" className="mb-6 flex flex-wrap items-center gap-x-10 gap-y-5 rounded-card border border-line bg-surface p-5">
      <div className="flex min-w-0 flex-1 basis-80 flex-wrap items-center gap-x-6 gap-y-4">
        <p role="timer" aria-label="Time on this ticket" className="font-display text-[40px] font-bold leading-none tabular-nums text-ink">
          {formatDuration(elapsed)}
        </p>
        <div className="min-w-0 flex-1 basis-52">
          <p className="text-caption text-ink-muted">{session ? (isActive ? "You work on" : "Paused") : "Next in your plan"}</p>
          {session?.task_id && session.project_id ? (
            <Link href={`/projects/${session.project_id}?task=${session.task_id}`} className="block text-sm font-semibold text-ink hover:underline">
              {session.task_title}
            </Link>
          ) : (
            <p className="text-sm font-semibold text-ink">{session ? "No ticket, just the time" : (next?.task_title ?? "Nothing planned yet")}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button disabled={isBusy} onClick={onControl} variant={isActive ? "secondary" : "default"}>
            {isActive ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            <span>{label}</span>
          </Button>
          {session && (
            <Button variant="secondary" disabled={isBusy} onClick={onFinish}>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Finish</span>
            </Button>
          )}
        </div>
      </div>
      <dl className="flex gap-8 text-xs">
        <div>
          <dt className="text-ink-muted">Done</dt>
          <dd className="type-numeric mt-0.5">
            {day.summary.completed} of {day.summary.planned}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Time worked</dt>
          <dd className="type-numeric mt-0.5 whitespace-nowrap">{formatFocusTotal(day.summary.focused_seconds)}</dd>
        </div>
      </dl>
    </section>
  );
}
