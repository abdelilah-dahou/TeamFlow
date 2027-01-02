import * as React from "react";
import { cn } from "@/lib/utils";

/** The chart's text field, for inputs, selects and textareas. */
export const fieldClasses =
  "h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted transition-colors hover:border-ink-muted focus-visible:outline-none focus-visible:border-focus focus-visible:ring-1 focus-visible:ring-focus aria-invalid:border-danger-text disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-raised disabled:text-ink-disabled pointer-coarse:min-h-11";

/** A field of several lines. */
export const textareaClasses = cn(fieldClasses, "h-auto min-h-24 py-2.5 leading-normal");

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

interface FieldProps {
  label: React.ReactNode;
  /** Said under the field. */
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** A label around its field, so that a click on the words reaches the field and screen readers read both. */
export function Field({ label, hint, required, className, children }: FieldProps) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-semibold text-ink">
        {label}
        {required && <span className="text-red-text" aria-hidden="true"> *</span>}
      </span>
      {children}
      {hint && <span className="mt-1.5 block text-caption text-ink-muted">{hint}</span>}
    </label>
  );
}
