"use client";

import React, { useState } from "react";
import {
  Rocket,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  RotateCcw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { apiErrorDetail } from "@/lib/api";
import { buttonVariants } from "@/components/ui/button";
import { safeExternalHref } from "@/lib/safe-url";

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

export function DeploymentStatusCard({
  data,
  onRollback,
}: {
  data: DeploymentCardData;
  onRollback?: () => Promise<void>;
}) {
  const [stages] = useState<PipelineStage[]>(data.stages || []);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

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

  const isSuccess = data.status === "deployed";
  const isDeploying = data.status === "deploying";

  const hasStages = stages && stages.length > 0;

  return (
    <div className="rounded-card border border-info-text/35 bg-surface shadow-float overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-3.5 bg-info-soft border-b border-line">
        <div className="flex items-center gap-3">
          <div
            className={`h-9 w-9 rounded-control flex items-center justify-center border ${
              isSuccess
                ? "bg-success-soft border-success-text/35 text-success-text"
                : isDeploying
                ? "bg-info-soft border-info-text/35 text-info-text"
                : "bg-red-soft border-red-line text-red-text"
            }`}
          >
            {isDeploying ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Rocket className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-ink">
                DevOps CI/CD deployment · {data.environment}
              </h4>
              <span
                className={`text-caption font-mono font-bold px-2 py-0.5 rounded-sm border ${
                  isSuccess
                    ? "bg-success-soft text-success-text border-success-text/35"
                    : isDeploying
                    ? "bg-info-soft text-info-text border-info-text/35"
                    : "bg-red-soft text-red-text border-red-line"
                }`}
              >
                {data.status.charAt(0).toUpperCase() + data.status.slice(1)}
              </span>
            </div>
            <div className="flex items-center gap-2 text-caption font-mono text-ink-muted mt-0.5">
              <span>{data.version}</span>
              {data.commit_hash && (
                <>
                  <span>•</span>
                  <span className="text-info-text">{data.commit_hash.slice(0, 7)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {safeExternalHref(data.deployed_url) && (
            <a
              href={safeExternalHref(data.deployed_url)!}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <span>View app</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {onRollback && data.can_rollback !== false && (
            <button
              type="button"
              onClick={handleRollback}
              disabled={isRollingBack}
              className={buttonVariants({ variant: "danger", size: "sm" })}
            >
              <RotateCcw className={`h-3 w-3 ${isRollingBack ? "animate-spin" : ""}`} />
              <span>Rollback</span>
            </button>
          )}
          {hasStages && (
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1.5 rounded-control text-ink-muted hover:text-ink transition cursor-pointer"
            >
              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Expanded Pipeline Stages */}
      {isExpanded && hasStages && (
        <div className="p-3 bg-bg space-y-2 border-t border-line">
          <span className="type-overline text-ink-muted">
            Pipeline stages:
          </span>
          <div className="space-y-1.5">
            {stages.map((stg, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-2 rounded-control bg-surface border border-line text-xs"
              >
                <div className="flex items-center gap-2">
                  {stg.status === "success" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success-text" />
                  ) : stg.status === "running" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-info-text" />
                  ) : stg.status === "failed" ? (
                    <XCircle className="h-3.5 w-3.5 text-ink-muted" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 text-ink-muted" />
                  )}
                  <span className="text-ink font-medium">{stg.name}</span>
                </div>
                {stg.duration_seconds && (
                  <span className="text-caption font-mono text-ink-muted">
                    {stg.duration_seconds}s
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
