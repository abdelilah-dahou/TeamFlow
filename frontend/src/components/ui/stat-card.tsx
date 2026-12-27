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
      <div className="flex items-center justify-between">
        <div className="p-2 rounded-control bg-red-soft text-red-text">
          <Icon className="h-5 w-5" />
        </div>
        {trend && (
          <span className="text-caption font-semibold text-success-text bg-success-soft px-2 py-0.5 rounded-sm">
            {trend}
          </span>
        )}
      </div>
      <div className="mt-3 font-mono text-2xl font-medium tabular-nums tracking-[-0.02em] text-ink">{value}</div>
      <div className="mt-1 text-xs font-semibold text-ink-muted">{label}</div>
      {subtitle && <div className="text-caption text-ink-muted mt-0.5">{subtitle}</div>}
    </div>
  );
});
StatCard.displayName = "StatCard";
