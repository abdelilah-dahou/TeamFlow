import * as React from "react";
import { cn } from "@/lib/utils";

export interface StatCardProps {
  label: string;
  value: number | string;
  subtitle?: React.ReactNode;
  /** No longer shown; pages that are not redesigned yet still pass it. */
  icon?: unknown;
  className?: string;
}

/** One figure and its name. Put several in a StatRow. */
export function StatCard({ label, value, subtitle, className }: StatCardProps) {
  return (
    <div className={cn("rounded-card border border-line bg-surface p-4", className)}>
      <div className="text-xs font-medium text-ink-muted">{label}</div>
      <div className="type-numeric mt-1 text-ink">{value}</div>
      {subtitle && <div className="mt-1 text-caption text-ink-muted">{subtitle}</div>}
    </div>
  );
}

/** Figures that belong together: two beside each other on a phone, all in one row on a computer. */
export function StatRow({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("grid grid-cols-2 gap-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none", className)} {...props} />;
}
