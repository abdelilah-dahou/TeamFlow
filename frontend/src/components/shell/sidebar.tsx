"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import type { User } from "@/lib/types";
import { Avatar, roleLabel } from "@/lib/ui";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { Button } from "@/components/ui/button";
import { NavList } from "./nav-list";
import { NotificationMenu } from "./notification-menu";
import type { Notifications } from "./use-notifications";
import { WorkspaceLink } from "./workspace-link";

/** The frame of the app on a computer. It stays in place while the page scrolls. */
export function Sidebar({ user, logout, notifications }: { user: User; logout: () => void; notifications: Notifications }) {
  return (
    <aside
      aria-label="Workspace sidebar"
      className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface md:flex"
    >
      <div className="space-y-4 px-3 pb-4 pt-4">
        <div className="flex items-center justify-between pl-2.5">
          <Link
            href="/dashboard"
            className="rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            aria-label="TeamFlow home"
          >
            <Wordmark />
          </Link>
          <NotificationMenu {...notifications} align="left" />
        </div>
        <WorkspaceLink user={user} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <NavList user={user} label="Primary navigation" />
      </div>

      <div className="flex items-center gap-1 border-t border-line p-3">
        <Link
          href="/profile"
          aria-label="View my profile"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-1.5 py-1 hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Avatar name={user.name} email={user.email} size={30} isAi={user.is_ai_agent} />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-xs font-semibold text-ink">{user.name || user.email}</span>
            <span className="block truncate text-caption text-ink-muted">{roleLabel(user.role, user.is_ai_agent)}</span>
          </span>
        </Link>
        <ThemeToggle />
        <Button
          variant="ghost"
          size="icon"
          onClick={logout}
          aria-label="Sign out of workspace"
          title="Sign out"
          className="text-ink-muted hover:text-ink"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </aside>
  );
}
