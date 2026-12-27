import * as React from "react";
import { memo } from "react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  value: number | string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  trend?: string;
  color?: string;
  className?: string;
}

export const StatCard = memo(function StatCard({
  label,
  value,
  subtitle,
  icon: Icon,
  trend,
  color = "border-line bg-surface",
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "rounded-card border p-5",
        color,
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-ink-muted">{label}</div>
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-red-soft text-red-text">
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
      <div className="type-numeric mt-2 text-ink">{value}</div>
      {(trend || subtitle) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          {trend && (
            <span className="rounded-sm bg-success-soft px-1.5 py-0.5 font-semibold tabular-nums text-success-text">{trend}</span>
          )}
          {subtitle}
        </div>
      )}
    </div>
  );
});
StatCard.displayName = "StatCard";
