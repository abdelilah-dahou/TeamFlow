import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { fieldClasses } from "./input";
import { ChevronDown } from "lucide-react";

export const selectVariants = cva(
  cn(fieldClasses, "cursor-pointer appearance-none truncate pr-9"),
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
  /** For the box around the select, such as its width. */
  boxClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, boxClassName, variant, error, children, ...props }, ref) => {
    return (
      <div className={cn("relative w-full", boxClassName)}>
        <select
          ref={ref}
          className={cn(selectVariants({ variant: error ? "danger" : variant, className }))}
          aria-invalid={error ? true : undefined}
          {...props}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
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
