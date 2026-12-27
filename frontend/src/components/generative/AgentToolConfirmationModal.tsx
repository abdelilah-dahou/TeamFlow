"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  X,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import type { ToolConfirmationRequest } from "@/lib/useAgentStream";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function AgentToolConfirmationModal({
  request,
  onResolve,
  onClose,
  canDecide = true,
  busy = false,
}: {
  request: ToolConfirmationRequest;
  onResolve: (approved: boolean, feedback?: string) => void;
  onClose: () => void;
  /** False for people who may not decide releases; they see the request, not the buttons. */
  canDecide?: boolean;
  busy?: boolean;
}) {
  const [feedback, setFeedback] = useState("");
  const reason = feedback.trim();

  const isHighDanger = request.dangerLevel === "high";

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center bg-overlay p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-lg rounded-modal bg-surface-overlay p-6 shadow-modal border border-warning-text/35 space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-line pb-3">
          <div className="flex items-center gap-3">
            <div
              className={`h-10 w-10 rounded-control flex items-center justify-center border ${
                isHighDanger
                  ? "bg-red-soft border-red-line text-red-text"
                  : "bg-warning-soft border-warning-text/35 text-warning-text"
              }`}
            >
              {isHighDanger ? <ShieldAlert className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">
                  Human confirmation required
                </h3>
                <span
                  className={`text-caption font-semibold capitalize px-1.5 py-0.5 rounded-sm ${
                    isHighDanger
                      ? "bg-red-soft border border-red-line text-red-text"
                      : "bg-warning-soft border border-warning-text/35 text-warning-text"
                  }`}
                >
                  {request.dangerLevel} risk
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                An autonomous agent is requesting permission to execute a privileged tool.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-control p-1.5 text-ink-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action Details */}
        <div className="space-y-3">
          <div>
            <span className="type-overline text-ink-muted">
              Tool action:
            </span>
            <div className="text-sm font-bold text-ink mt-0.5 font-mono flex items-center gap-2">
              <Terminal className="h-4 w-4 text-warning-text" />
              <span>{request.title || request.toolName}</span>
            </div>
          </div>

          <div className="rounded-control border border-line bg-bg p-3 text-xs text-ink leading-relaxed">
            {request.description}
          </div>

          {/* Arguments payload */}
          {request.arguments && Object.keys(request.arguments).length > 0 && (
            <div className="space-y-1">
              <span className="type-overline text-ink-muted">
                Payload arguments:
              </span>
              <pre className="p-3 rounded-control border border-line bg-surface-raised text-caption font-mono text-ink overflow-x-auto max-h-36">
                {JSON.stringify(request.arguments, null, 2)}
              </pre>
            </div>
          )}

          {/* Feedback input */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">
              Reason (required to reject):
            </label>
            <input
              type="text"
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="e.g. Approve only staging deployment; do not push to prod yet."
              className={cn(fieldClasses, "font-mono")}
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
          {canDecide ? (
            <>
              <button
                type="button"
                disabled={busy || !reason}
                title={reason ? undefined : "Type a reason to reject"}
                onClick={() => onResolve(false, reason)}
                className={buttonVariants({ variant: "secondary", className: "disabled:cursor-not-allowed" })}
              >
                <XCircle className="h-4 w-4 text-ink-muted" />
                <span>Reject action</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => onResolve(true, reason)}
                className={buttonVariants({ className: "disabled:cursor-not-allowed" })}
              >
                <CheckCircle2 className="h-4 w-4 text-on-red" />
                <span>{busy ? "Sending..." : "Approve execution"}</span>
              </button>
            </>
          ) : (
            <p className="text-xs text-ink-muted">
              Waiting for a workspace owner or admin to approve this release.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
