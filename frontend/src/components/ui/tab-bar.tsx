"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface TabBarProps<T extends string> {
  /** Says to screen readers what the parts are parts of. */
  label: string;
  items: readonly { value: T; label: React.ReactNode; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** The parts of one page or panel, in a row that scrolls sideways when it does not fit. */
export function TabBar<T extends string>({ label, items, value, onChange, className }: TabBarProps<T>) {
  const row = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const current = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (current && row.current) row.current.scrollLeft = current.offsetLeft - 24;
  }, [value]);

  return (
    <div
      ref={row}
      role="group"
      aria-label={label}
      className={cn("relative flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]", className)}
    >
      {items.map(({ value: item, label: text, icon: Icon }) => (
        <button
          key={item}
          type="button"
          aria-pressed={item === value}
          onClick={() => onChange(item)}
          className={cn(
            "flex h-10 shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 text-xs font-semibold transition-colors first:pl-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus pointer-coarse:min-h-11",
            item === value ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink"
          )}
        >
          {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
          {text}
        </button>
      ))}
    </div>
  );
}
