"use client";

import { useState } from "react";
import { Check, Circle, ExternalLink, Loader2, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiErrorDetail } from "@/lib/api";
import { safeExternalHref } from "@/lib/safe-url";
import { StatusDot } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

export interface PipelineStage {
  name: string;
  status: "pending" | "running" | "success" | "failed";
  duration_seconds?: number;
}

export interface DeploymentCardData {
  id?: number;
  environment: "production" | "staging" | "preview";
  status: "deployed" | "deploying" | "failed" | "rolled_back";
  version: string;
  commit_hash?: string;
  commit_message?: string;
  deployed_url?: string;
  stages?: PipelineStage[];
  can_rollback?: boolean;
}

const DOTS: Record<DeploymentCardData["status"], string> = {
  deployed: "bg-success-text",
  deploying: "bg-info-text",
  failed: "bg-red",
  rolled_back: "bg-line-strong",
};

const STAGE_ICONS: Record<PipelineStage["status"], React.ReactNode> = {
  success: <Check className="h-4 w-4 text-success-text" aria-hidden="true" />,
  running: <Loader2 className="h-4 w-4 animate-spin text-info-text" aria-hidden="true" />,
  failed: <X className="h-4 w-4 text-red-text" aria-hidden="true" />,
  pending: <Circle className="h-4 w-4 text-ink-muted" aria-hidden="true" />,
};

/** A version on its way to, or on, one of the places the project runs. */
export function DeploymentStatusCard({ data, onRollback }: { data: DeploymentCardData; onRollback?: () => Promise<void> }) {
  const [isRollingBack, setIsRollingBack] = useState(false);
  const url = safeExternalHref(data.deployed_url);
  const stages = data.stages ?? [];

  const handleRollback = async () => {
    if (!onRollback) return;
    setIsRollingBack(true);
    try {
      await onRollback();
      toast.success("Rollback requested");
    } catch (err) {
      toast.error(apiErrorDetail(err, "Rollback failed"));
    } finally {
      setIsRollingBack(false);
    }
  };

  return (
    <section aria-label="Deployment" className="rounded-card border border-line bg-surface text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h4 className="text-base font-bold text-ink">Deployment to {data.environment}</h4>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-caption text-ink-muted">
            <StatusDot dot={DOTS[data.status]}>{valueLabel(data.status)}</StatusDot>
            <span>{data.version}</span>
            {data.commit_hash && <span className="font-mono">{data.commit_hash.slice(0, 7)}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <span>Open the app</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
          {onRollback && data.can_rollback !== false && (
            <Button variant="danger" size="sm" onClick={handleRollback} isLoading={isRollingBack}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Roll back</span>
            </Button>
          )}
        </div>
      </div>
      {stages.length > 0 && (
        <details className="border-t border-line">
          <summary className="flex min-h-10 cursor-pointer items-center px-4 font-semibold text-ink pointer-coarse:min-h-11">
            {stages.length} {stages.length === 1 ? "step" : "steps"}
          </summary>
          <ol className="space-y-2 px-4 pb-4">
            {stages.map((stage, index) => (
              <li key={index} className="flex items-center gap-2 text-ink">
                {STAGE_ICONS[stage.status]}
                <span>{stage.name}</span>
                <span className="sr-only">{stage.status}</span>
                {Boolean(stage.duration_seconds) && <span className="ml-auto tabular-nums text-ink-muted">{stage.duration_seconds} s</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
