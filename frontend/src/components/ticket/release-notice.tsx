import { Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Agents stop before they merge. This says that they wait for somebody. */
export function ReleaseNotice({ title, canDecide, onOpen }: { title: string; canDecide: boolean; onOpen: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-strong p-4">
      <div className="flex min-w-0 items-start gap-3">
        <Rocket className="mt-0.5 h-4 w-4 shrink-0 text-red-text" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{canDecide ? "A release waits for your decision" : "A release waits for an owner or admin"}</p>
          <p className="text-xs text-ink-muted">{title}</p>
        </div>
      </div>
      <Button variant={canDecide ? "default" : "secondary"} onClick={onOpen}>
        {canDecide ? "Read and decide" : "Read it"}
      </Button>
    </div>
  );
}
