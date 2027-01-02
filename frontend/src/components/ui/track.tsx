import * as React from "react";
import { cn } from "@/lib/utils";

/** TeamFlow's own square, where something stands now: a ticket on its way, or how far a project is. */
function Mark({ done, className }: { done?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("block h-2.5 w-2.5 rotate-45 rounded-xs ring-3 ring-surface", done ? "bg-success-text" : "bg-red", className)}
    />
  );
}

interface StageTrackProps<T extends string> {
  stages: readonly { value: T; label: string }[];
  value: T;
  /** Makes the stages buttons that move the ticket. */
  onChange?: (value: T) => void;
  label: string;
  className?: string;
}

/**
 * The way every ticket goes, with the red square where it is now. Stages it has passed are dark.
 * This line is TeamFlow's signature; use it only for a real order of steps.
 */
export function StageTrack<T extends string>({ stages, value, onChange, label, className }: StageTrackProps<T>) {
  const at = stages.findIndex((stage) => stage.value === value);
  const last = stages.length - 1;
  return (
    <ol aria-label={label} className={cn("flex", className)}>
      {stages.map((stage, index) => {
        const current = index === at;
        const inside = (
          <>
            <span className="relative flex h-5 w-full items-center justify-center" aria-hidden="true">
              <span className={cn("absolute -left-0.5 right-1/2 h-0.5", index === 0 && "hidden", index <= at ? "bg-ink" : "bg-line")} />
              <span className={cn("absolute left-1/2 -right-0.5 h-0.5", index === last && "hidden", index < at ? "bg-ink" : "bg-line")} />
              {current ? (
                <Mark done={index === last} className="relative" />
              ) : (
                <span className={cn("relative h-2 w-2 rounded-full ring-3 ring-surface", index < at ? "bg-ink" : "bg-line-strong")} />
              )}
            </span>
            <span className={cn("block text-center text-caption", current ? "font-semibold text-ink" : "text-ink-muted")}>{stage.label}</span>
          </>
        );
        return (
          <li key={stage.value} className="min-w-0 flex-1" aria-current={current ? "step" : undefined}>
            {onChange ? (
              <button
                type="button"
                aria-pressed={current}
                onClick={() => onChange(stage.value)}
                className="w-full cursor-pointer rounded-control px-0.5 pb-1.5 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
              >
                {inside}
              </button>
            ) : (
              inside
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** How much is done, in percent, with the square at that place on the line. */
export function ProgressTrack({ value, label, className }: { value: number; label: string; className?: string }) {
  const part = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={part}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("relative mx-1.5 flex h-4 items-center", className)}
    >
      <span className="absolute inset-x-0 h-0.5 bg-line" />
      <span className="absolute left-0 h-0.5 bg-ink transition-[width]" style={{ width: `${part}%` }} />
      <span className="absolute -translate-x-1/2 transition-[left]" style={{ left: `${part}%` }}>
        <Mark done={part === 100} />
      </span>
    </div>
  );
}

/** A measured part of a whole, such as a score or used seats. It is no step on a way, so it has no square. */
export function Meter({ value, label, className }: { value: number; label: string; className?: string }) {
  const part = Math.min(100, Math.max(0, value));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={part}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("mt-1.5 h-1 overflow-hidden rounded-full bg-line", className)}
    >
      <span className="block h-full rounded-full bg-ink" style={{ width: `${part}%` }} />
    </div>
  );
}
