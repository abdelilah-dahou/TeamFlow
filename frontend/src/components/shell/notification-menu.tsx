"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import type { Notification } from "@/lib/types";
import { dayAndTime } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useDismiss } from "@/components/ui/use-dismiss";
import type { Notifications } from "./use-notifications";

/** The bell and the list it opens. `align`: the side of the bell the list grows from. */
export function NotificationMenu({ notifications, markAllRead, markSingleRead, align }: Notifications & { align: "left" | "right" }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const unread = notifications.filter((n) => !n.is_read).length;

  useDismiss(box, bell, isOpen, () => setIsOpen(false));

  const openOne = (notification: Notification) => {
    void markSingleRead(notification.id);
    if (notification.link) router.push(notification.link);
    setIsOpen(false);
  };

  return (
    <div ref={box} className="relative">
      <Button
        ref={bell}
        variant="ghost"
        size="icon"
        className="relative text-ink-muted hover:text-ink"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={isOpen}
      >
        <Bell className="h-4.5 w-4.5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-red px-1 text-[11px] font-bold leading-none text-on-red pointer-coarse:right-1 pointer-coarse:top-1">
            {unread}
          </span>
        )}
      </Button>
      {isOpen && (
        <div
          role="region"
          aria-label="Notifications panel"
          className={cn(
            "absolute z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] animate-fade rounded-card border border-line bg-surface-overlay text-ink shadow-float",
            align === "left" ? "left-0" : "right-0"
          )}
        >
          <div className="flex min-h-12 items-center justify-between gap-2 border-b border-line py-1 pl-4 pr-2">
            <h2 className="text-sm font-bold">Notifications</h2>
            {unread > 0 && (
              <Button variant="ghost" size="sm" onClick={markAllRead}>
                Mark all read
              </Button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="px-4 py-5 text-xs text-ink-muted">
              Nothing yet. You hear here about tickets you work on, comments and releases.
            </p>
          ) : (
            <ul className="max-h-[min(24rem,60vh)] divide-y divide-line overflow-y-auto">
              {notifications.slice(0, 10).map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openOne(n)}
                    className="flex w-full cursor-pointer gap-3 px-4 py-3 text-left hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                  >
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.is_read ? "bg-transparent" : "bg-red")} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-xs text-ink", !n.is_read && "font-semibold")}>
                        {!n.is_read && <span className="sr-only">Unread: </span>}
                        {n.title}
                      </span>
                      <span className="block text-caption text-ink-muted">{n.message}</span>
                      <span className="mt-0.5 block text-caption text-ink-muted">{dayAndTime(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
