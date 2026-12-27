import { cn } from "@/lib/utils";

/** The Carmin square: red, turned 45 degrees. Decorative, so always pair it with the product name. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block h-3.5 w-3.5 shrink-0 rotate-45 rounded-xs bg-red", className)}
      aria-hidden="true"
    />
  );
}

/** The brand chart's wordmark: the square followed by the product name in the display face. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5 font-display text-[19px] font-extrabold leading-none tracking-[-0.02em] text-ink",
        className
      )}
    >
      <BrandMark />
      TeamFlow
    </span>
  );
}
