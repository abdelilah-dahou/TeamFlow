import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "inline-flex items-center gap-1 font-semibold rounded-sm border border-transparent transition-colors",
  {
    variants: {
      variant: {
        default: "bg-surface-raised text-ink-muted border-line",
        red: "bg-red-soft text-red-text",
        success: "bg-success-soft text-success-text",
        warning: "bg-warning-soft text-warning-text",
        info: "bg-info-soft text-info-text",
        danger: "bg-danger-soft text-danger-text",
        outline: "border-current bg-transparent text-ink-muted",
      },
      size: {
        sm: "px-1.5 py-0.5 text-overline",
        md: "px-2 py-0.5 text-caption",
        lg: "px-2.5 py-1 text-xs",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} {...props} />
  );
}
