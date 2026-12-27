import * as React from "react";
import { cn } from "@/lib/utils";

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
          "flex h-9 w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted transition-colors",
          "hover:border-ink-muted focus-visible:outline-none focus-visible:border-focus focus-visible:ring-1 focus-visible:ring-focus",
          "disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-raised disabled:text-ink-disabled",
          error && "border-danger-text",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
