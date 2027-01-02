"use client";

import React from "react";
import {
  Activity,
  Cpu,
  Coins,
  Clock,
  Zap,
} from "lucide-react";

export interface AgentRunData {
  session_id: string;
  total_tokens?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  cost_usd?: number | string;
  duration_seconds?: number;
  model?: string;
  steps_count?: number;
}

export function AgentRunCard({ data }: { data: AgentRunData }) {
  const formattedCost =
    typeof data.cost_usd === "number"
      ? `$${data.cost_usd.toFixed(4)}`
      : data.cost_usd
      ? String(data.cost_usd)
      : null;

  return (
    <div className="rounded-card border border-line bg-surface shadow-float overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-3.5 bg-surface-raised border-b border-line">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-control bg-surface-raised border border-line text-ink-muted flex items-center justify-center">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="type-overline text-ink">
                Agent run
              </span>
            </div>
            <div className="text-caption font-mono text-ink-muted truncate max-w-xs mt-0.5">
              session: <span className="text-ink-muted font-semibold">{data.session_id}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="flex flex-wrap gap-2 p-3 bg-bg border-b border-line text-xs">
        {data.total_tokens !== undefined && (
          <div className="flex-1 min-w-[120px] p-2.5 rounded-control bg-surface border border-line">
            <div className="type-overline flex items-center gap-1 text-ink-muted">
              <Cpu className="h-3.5 w-3.5 text-ink-muted" />
              <span>Tokens</span>
            </div>
            <div className="text-sm font-bold text-ink font-mono mt-1">
              {data.total_tokens.toLocaleString()}
            </div>
          </div>
        )}

        {formattedCost && (
          <div className="flex-1 min-w-[120px] p-2.5 rounded-control bg-surface border border-line">
            <div className="type-overline flex items-center gap-1 text-ink-muted">
              <Coins className="h-3.5 w-3.5 text-success-text" />
              <span>Cost</span>
            </div>
            <div className="text-sm font-bold text-success-text font-mono mt-1">
              {formattedCost}
            </div>
          </div>
        )}

        {data.duration_seconds !== undefined && (
          <div className="flex-1 min-w-[120px] p-2.5 rounded-control bg-surface border border-line">
            <div className="type-overline flex items-center gap-1 text-ink-muted">
              <Clock className="h-3.5 w-3.5 text-warning-text" />
              <span>Latency</span>
            </div>
            <div className="text-sm font-bold text-ink font-mono mt-1">
              {data.duration_seconds.toFixed(2)}s
            </div>
          </div>
        )}

        {data.model && (
          <div className="flex-1 min-w-[120px] p-2.5 rounded-control bg-surface border border-line">
            <div className="type-overline flex items-center gap-1 text-ink-muted">
              <Activity className="h-3.5 w-3.5 text-info-text" />
              <span>Model</span>
            </div>
            <div className="text-xs font-bold text-ink font-mono mt-1 truncate">
              {data.model}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
