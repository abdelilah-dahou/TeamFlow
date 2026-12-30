import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

const styles = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control border border-transparent font-semibold transition-colors duration-150 cursor-pointer active:translate-y-px disabled:pointer-events-none disabled:border-transparent disabled:bg-surface-raised disabled:text-ink-disabled focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:ring-focus",
  {
    variants: {
      variant: {
        default: "bg-red text-on-red hover:bg-red-hover hover:shadow-red active:bg-red-press active:shadow-none",
        secondary: "bg-surface-raised border-line text-ink hover:border-line-strong",
        outline: "bg-transparent border-line-strong text-ink hover:bg-surface-raised",
        ghost: "bg-transparent text-ink hover:bg-surface-raised",
        inverse: "bg-inverse text-on-inverse hover:bg-ink-muted",
        danger: "bg-red-soft border-red-line text-red-text hover:bg-red hover:border-red hover:text-on-red",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-5 text-[16px]",
        icon: "h-8 w-8 p-0 shrink-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
);

/** Button classes for a link or a plain button; `className` wins over the defaults. */
export function buttonVariants({
  className,
  ...variants
}: VariantProps<typeof styles> & { className?: string } = {}): string {
  return cn(styles(variants), className);
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof styles> {
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, isLoading, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={buttonVariants({ variant, size, className })}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading && (
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
