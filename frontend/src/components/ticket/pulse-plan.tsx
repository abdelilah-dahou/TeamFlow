import Link from "next/link";
import { Check, Pause, Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { PulseFocusSession, PulsePlanItem, PulseTimeBlock } from "@/lib/types";

const BLOCKS: { id: PulseTimeBlock; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

interface PulsePlanProps {
  projectId?: number;
  session: PulseFocusSession | null;
  /** Seconds worked in this session. */
  elapsed: number;
  plan: PulsePlanItem | null;
  /** The part of the day that is being saved. */
  saving: PulseTimeBlock | null;
  onStart: () => void;
  onUpdate: (action: "pause" | "resume" | "complete") => void;
  onPlan: (block: PulseTimeBlock) => void;
}

/** Your own work on this ticket: the clock that runs while you do it, and when you do it today. */
export function PulsePlan({ projectId, session, elapsed, plan, saving, onStart, onUpdate, onPlan }: PulsePlanProps) {
  const isActive = session?.status === "active";
  return (
    <div className="divide-y divide-line rounded-card border border-line">
      <div className="p-4">
        <h3 className="text-base font-bold">Work on it now</h3>
        <p className="mt-0.5 text-xs text-ink-muted">The clock counts your time on this ticket.</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
          <span className="type-numeric" role="timer">
            {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </span>
          <div className="flex flex-wrap gap-2">
            {!session && (
              <Button variant="secondary" onClick={onStart}>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Start the clock</span>
              </Button>
            )}
            {session && (
              <>
                <Button variant="secondary" onClick={() => onUpdate(isActive ? "pause" : "resume")}>
                  {isActive ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
                  <span>{isActive ? "Pause" : "Go on"}</span>
                </Button>
                <Button variant="secondary" onClick={() => onUpdate("complete")}>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Finish</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
      <div className="p-4">
        <h3 className="text-base font-bold">Plan it for today</h3>
        {plan ? (
          <p className="mt-1 text-sm text-ink">It is in your plan for this {plan.time_block}.</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {BLOCKS.map(({ id, label }) => (
              <Button key={id} variant="secondary" disabled={saving !== null} isLoading={saving === id} onClick={() => onPlan(id)}>
                {label}
              </Button>
            ))}
          </div>
        )}
        <Link href={projectId ? `/pulse?project=${projectId}` : "/pulse"} className={buttonVariants({ variant: "ghost", className: "-ml-4 mt-2" })}>
          Open your day in Pulse
        </Link>
      </div>
    </div>
  );
}
