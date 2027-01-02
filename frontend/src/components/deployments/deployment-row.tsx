import { GitBranch, RotateCcw, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Deployment, DeploymentStatus } from "@/lib/types";
import { dayAndTime, StatusDot } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

const DOTS: Record<DeploymentStatus, string> = {
  queued: "bg-line-strong",
  in_progress: "bg-info-text",
  success: "bg-success-text",
  failed: "bg-red",
  rolled_back: "bg-line-strong",
  cancelled: "bg-line-strong",
};

interface DeploymentRowProps {
  deployment: Deployment;
  onLogs: () => void;
  /** Puts this version back. Without it there is no button. */
  onRollBack?: () => void;
}

/** One version that went, or goes, to one of the places the project runs. */
export function DeploymentRow({ deployment: d, onLogs, onRollBack }: DeploymentRowProps) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-center gap-x-3 text-sm">
          <span className="font-semibold text-ink">{d.project_name || `Project ${d.project}`}</span>
          <span className="text-ink-muted">{valueLabel(d.environment)}</span>
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-caption text-ink-muted">
          <span>{dayAndTime(d.started_at)}</span>
          {d.triggered_by_name && <span>by {d.triggered_by_name}</span>}
        </p>
      </div>
      <p className="w-full font-mono text-caption text-ink-muted sm:w-56">
        <span className="flex min-w-0 items-center gap-1.5">
          <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{d.branch || "main"}</span>
          {d.commit_sha && <span className="shrink-0">{d.commit_sha.slice(0, 7)}</span>}
        </span>
      </p>
      <span className="w-28">
        <StatusDot dot={DOTS[d.status] ?? DOTS.queued}>{valueLabel(d.status)}</StatusDot>
      </span>
      <div className="flex min-w-44 gap-1 max-sm:-ml-3 sm:justify-end">
        {onRollBack && (
          <Button variant="ghost" size="sm" onClick={onRollBack}>
            <RotateCcw className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            <span>Roll back</span>
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={onLogs}>
          <ScrollText className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span>Logs</span>
        </Button>
      </div>
    </li>
  );
}
