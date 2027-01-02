import * as React from "react";
import { RotateCcw, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  text: React.ReactNode;
  /** Announces the notice to screen readers when something went wrong. */
  alert?: boolean;
  className?: string;
  /** What to do next: the button or link that fills the page. */
  children?: React.ReactNode;
}

/** In the place of a list that has nothing in it, or that somebody may not see. It says what to do next. */
export function EmptyState({ icon: Icon, title, text, alert, className, children }: EmptyStateProps) {
  return (
    <div
      role={alert ? "alert" : undefined}
      className={cn("rounded-card border border-dashed border-line-strong px-5 py-8 sm:px-8 sm:py-10", className)}
    >
      {Icon && <Icon className="mb-4 h-6 w-6 text-ink-muted" aria-hidden="true" />}
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="mt-1 max-w-[52ch] text-sm text-ink-muted">{text}</p>
      {children && <div className="mt-5 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

/** In the place of something that could not be loaded. `what` fits in "… could not be loaded". */
export function LoadError({ what, onRetry, className }: { what: string; onRetry?: () => void; className?: string }) {
  return (
    <EmptyState
      icon={TriangleAlert}
      alert
      className={className}
      title={`${what} could not be loaded`}
      text="TeamFlow did not answer as expected. Check your connection and try again. If it stays like this, tell the person who runs your TeamFlow."
    >
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>Try again</span>
        </Button>
      )}
    </EmptyState>
  );
}
