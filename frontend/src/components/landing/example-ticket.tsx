"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { StageTrack } from "@/components/ui/track";
import type { TaskStatus } from "@/lib/types";
import { PriorityMark, STAGES, TaskTypeMark } from "@/lib/ui";

interface Step {
  who: string;
  isAi?: boolean;
  did: string;
  said: string;
}

const STEPS: Record<TaskStatus, Step> = {
  todo: { who: "Mia Brandt", did: "wrote the ticket", said: "Companies ask to pay later. Add “by invoice” to the ways to pay." },
  in_progress: { who: "Frontend agent", isAi: true, did: "took it on", said: "The new choice is on the payment page. The change is ready to be read." },
  in_review: { who: "Jonas Weber", did: "read the change", said: "Good. Please show the date by which the invoice has to be paid." },
  qa: { who: "Mia Brandt", did: "tried it out and sent it back", said: "An invoice without a company name goes through. It should ask for the name." },
  done: { who: "Mia Brandt", did: "approved it", said: "It asks for the name now. This can go out." },
};

/** An invented ticket that a visitor can move, to see what a ticket is before there is an account. */
export function ExampleTicket() {
  const [stage, setStage] = useState<TaskStatus>("in_progress");
  const step = STEPS[stage];
  return (
    <figure className="rounded-card border border-line bg-surface shadow-float">
      <figcaption className="border-b border-line px-4 py-3 text-xs text-ink-muted sm:px-6">
        An example ticket. Choose a stage to see what happens there.
      </figcaption>
      <div className="p-4 sm:p-6">
        <p className="font-display text-xl font-bold text-ink">Customers can pay by invoice</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <TaskTypeMark type="feature" />
          <PriorityMark priority="high" />
        </div>
        <StageTrack stages={STAGES} value={stage} onChange={setStage} label="Stage of the example ticket" className="-mx-2 my-6" />
        <div aria-live="polite" className="flex min-h-28 items-start gap-3 sm:min-h-24">
          <Avatar name={step.who} size={36} isAi={step.isAi} />
          <div className="min-w-0 text-sm">
            <p className="text-ink">
              <strong className="font-semibold">{step.who}</strong> <span className="text-ink-muted">{step.did}</span>
            </p>
            <p className="mt-1 text-ink">{step.said}</p>
          </div>
        </div>
      </div>
    </figure>
  );
}
