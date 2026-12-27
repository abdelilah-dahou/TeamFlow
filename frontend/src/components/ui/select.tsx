import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";

export const selectVariants = cva(
  "w-full appearance-none rounded-control border bg-surface px-3 py-2.5 pr-9 text-xs text-ink transition-colors duration-150 focus-visible:outline-none focus-visible:border-focus focus-visible:ring-1 focus-visible:ring-focus disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-raised disabled:text-ink-disabled",
  {
    variants: {
      variant: {
        default: "border-line-strong hover:border-ink-muted",
        danger: "border-danger-text",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement>,
    VariantProps<typeof selectVariants> {
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, variant, error, children, ...props }, ref) => {
    return (
      <div className="relative w-full">
        <select
          ref={ref}
          className={cn(selectVariants({ variant: error ? "danger" : variant, className }))}
          aria-invalid={Boolean(error)}
          {...props}
        >
          {children}
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-ink-muted">
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </div>
        {error && (
          <p className="mt-1 text-xs text-danger-text font-medium" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Select.displayName = "Select";
