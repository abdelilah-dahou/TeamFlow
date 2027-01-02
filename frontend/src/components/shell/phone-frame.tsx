"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import type { User } from "@/lib/types";
import { Avatar, roleLabel } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { Button } from "@/components/ui/button";
import { useDialog } from "@/components/ui/use-dialog";
import { isOpen, navGroups, PHONE_PAGES } from "./nav-items";
import { NavList } from "./nav-list";
import { NotificationMenu } from "./notification-menu";
import type { Notifications } from "./use-notifications";
import { WorkspaceLink } from "./workspace-link";

/** Above the page on a phone: the name, the bell and the person. */
export function PhoneTopBar({ user, notifications }: { user: User; notifications: Notifications }) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-surface px-4 md:hidden">
      <Link
        href="/dashboard"
        aria-label="TeamFlow home"
        className="flex h-11 items-center rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <Wordmark />
      </Link>
      <div className="flex items-center">
        <NotificationMenu {...notifications} align="right" />
        <Link
          href="/profile"
          aria-label="User profile settings"
          className="-mr-1.5 flex h-11 w-11 items-center justify-center rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Avatar name={user.name} email={user.email} size={32} isAi={user.is_ai_agent} />
        </Link>
      </div>
    </header>
  );
}

const TAB =
  "flex h-14 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium leading-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus";

/** Below the page on a phone, near the thumb: the four pages used all day, and everything else behind "More". */
export function PhoneTabs({ user, logout }: { user: User; logout: () => void }) {
  const pathname = usePathname();
  const [moreIsOpen, setMoreIsOpen] = useState(false);
  const pages = navGroups(user)
    .flatMap(({ items }) => items)
    .filter(({ href }) => PHONE_PAGES.includes(href));
  const isElsewhere = !pages.some(({ href }) => isOpen(href, pathname));

  return (
    <>
      <nav
        aria-label="Main pages"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface px-1 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {pages.map(({ href, label, short, icon: Icon }) => {
          const active = isOpen(href, pathname);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(TAB, active ? "font-semibold text-ink" : "text-ink-muted")}
            >
              <Icon className={cn("h-5 w-5", active && "text-red-text")} aria-hidden="true" />
              <span className="truncate">{short ?? label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreIsOpen(true)}
          aria-expanded={moreIsOpen}
          className={cn(TAB, isElsewhere ? "font-semibold text-ink" : "text-ink-muted")}
        >
          <Menu className={cn("h-5 w-5", isElsewhere && "text-red-text")} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      {moreIsOpen && <MoreSheet user={user} logout={logout} onClose={() => setMoreIsOpen(false)} />}
    </>
  );
}

function MoreSheet({ user, logout, onClose }: { user: User; logout: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, true, onClose);
  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex animate-fade items-end bg-overlay md:hidden"
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="All pages"
        tabIndex={-1}
        className="flex max-h-[88dvh] w-full animate-rise flex-col rounded-t-modal border-t border-line bg-surface shadow-modal focus:outline-none"
      >
        <div className="flex items-center gap-2 p-3">
          <div className="min-w-0 flex-1">
            <WorkspaceLink user={user} onNavigate={onClose} />
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close menu">
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <NavList user={user} label="All pages" onNavigate={onClose} />
        </div>
        <div className="space-y-3 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <ThemeToggle variant="segmented" className="flex w-full" />
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate pl-1 text-xs text-ink-muted">
              <span className="font-semibold text-ink">{user.name || user.email}</span>, {roleLabel(user.role, user.is_ai_agent)}
            </p>
            <Button variant="secondary" onClick={logout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
