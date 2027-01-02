"use client";

import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { useDismiss } from "./use-dismiss";

export interface MenuItem {
  label: string;
  /** One short line about what it does. */
  hint?: string;
  icon?: LucideIcon;
  /** Goes to a page. Without it, the item does `onSelect`. */
  href?: string;
  onSelect?: () => void;
  disabled?: boolean;
}

const ITEM =
  "flex w-full cursor-pointer items-start gap-3 rounded-control px-3 py-2 text-left hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:outline-none aria-disabled:cursor-not-allowed aria-disabled:opacity-60 pointer-coarse:min-h-11";

/** The actions of a page that are not its main one, behind one button. */
export function Menu({ label, icon: Icon, items }: { label: string; icon?: LucideIcon; items: MenuItem[] }) {
  const [isOpen, setIsOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  useDismiss(box, button, isOpen, () => setIsOpen(false));

  const entries = () => [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
  React.useEffect(() => {
    if (isOpen) entries()[0]?.focus();
  }, [isOpen]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const all = entries();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (event.key === "Tab") setIsOpen(false);
    if (to === undefined) return;
    event.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  };

  return (
    <div ref={box} className="relative">
      <Button ref={button} variant="secondary" aria-haspopup="menu" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        {Icon && <Icon className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
        <span>{label}</span>
      </Button>
      {isOpen && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
          className="absolute left-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] animate-fade rounded-card border border-line bg-surface-overlay p-1.5 shadow-float sm:left-auto sm:right-0"
        >
          {items.map(({ label: text, hint, icon: ItemIcon, href, onSelect, disabled }) => {
            const inside = (
              <>
                {ItemIcon && <ItemIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />}
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-ink">{text}</span>
                  {hint && <span className="block text-caption text-ink-muted">{hint}</span>}
                </span>
              </>
            );
            const choose = () => {
              if (disabled) return;
              setIsOpen(false);
              onSelect?.();
            };
            return href ? (
              <Link key={text} role="menuitem" tabIndex={-1} href={href} className={ITEM} onClick={choose}>
                {inside}
              </Link>
            ) : (
              <button key={text} type="button" role="menuitem" tabIndex={-1} aria-disabled={disabled || undefined} className={cn(ITEM)} onClick={choose}>
                {inside}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
