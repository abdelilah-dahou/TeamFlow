import * as React from "react";
import { cn } from "@/lib/utils";

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: React.ReactNode;
  /** Said under the label. */
  hint?: React.ReactNode;
}

/** A box to tick with its words beside it. The whole line can be tapped. */
export function Checkbox({ label, hint, className, ...props }: CheckboxProps) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 py-1.5 text-sm text-ink pointer-coarse:min-h-11 pointer-coarse:items-center", className)}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-red pointer-coarse:mt-0 pointer-coarse:h-5 pointer-coarse:w-5" {...props} />
      <span>
        {label}
        {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}
