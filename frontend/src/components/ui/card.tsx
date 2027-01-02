import * as React from "react";
import { cn } from "@/lib/utils";

/** A plain bordered ground. Lists are one card with divided rows, not a card for every row. */
export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("rounded-card border border-line bg-surface text-ink", className)} {...props} />
  )
);
Card.displayName = "Card";

interface PanelProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Beside the title: a count, a status or a button. */
  aside?: React.ReactNode;
}

/** A part of a page with its own title, on a card. */
export function Panel({ title, description, aside, className, children, ...props }: PanelProps) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className={cn("rounded-card border border-line bg-surface p-4 text-ink sm:p-6", className)} {...props}>
      <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2", children && "mb-4")}>
        <div className="min-w-0 flex-1 basis-56">
          <h2 id={id} className="text-lg font-bold text-ink">
            {title}
          </h2>
          {description && <p className="mt-1 max-w-prose text-xs text-ink-muted">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
