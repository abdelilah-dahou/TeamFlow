import * as React from "react";
import { cn } from "@/lib/utils";

/** The chart's text field, for inputs, selects and textareas. */
export const fieldClasses =
  "h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted transition-colors hover:border-ink-muted focus-visible:outline-none focus-visible:border-focus focus-visible:ring-1 focus-visible:ring-focus aria-invalid:border-danger-text disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-raised disabled:text-ink-disabled";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", error, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        aria-invalid={error ? true : undefined}
        className={cn(
          fieldClasses,
          error && "border-danger-text",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
