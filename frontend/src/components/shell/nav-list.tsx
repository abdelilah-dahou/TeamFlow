"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/Wordmark";
import { isOpen, navGroups } from "./nav-items";

/** Every page somebody may open, with the red square at the one that is open. */
export function NavList({ user, label, onNavigate }: { user: User; label: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="space-y-5">
      {navGroups(user).map(({ title, items }) => (
        <div key={title ?? "work"}>
          {title && <div className="px-2.5 pb-1 text-caption font-medium text-ink-muted">{title}</div>}
          <ul className="space-y-0.5">
            {items.map(({ href, label: name, icon: Icon }) => {
              const active = isOpen(href, pathname);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-2.5 rounded-control px-2.5 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:h-11",
                      active
                        ? "bg-surface-raised font-semibold text-ink"
                        : "font-medium text-ink-muted hover:bg-surface-raised hover:text-ink"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{name}</span>
                    {active && <BrandMark className="ml-auto h-2 w-2" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
