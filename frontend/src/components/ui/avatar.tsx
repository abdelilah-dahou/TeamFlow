import * as React from "react";
import { cn } from "@/lib/utils";
import type { UserStatus } from "@/lib/types";

const STATUS_DOTS: Record<UserStatus, string> = {
  active: "bg-success-text",
  offline: "bg-ink-disabled",
  pending: "bg-warning-text",
  disabled: "bg-red",
};

export function getInitials(name: string, email = ""): string {
  const source = name?.trim() || email;
  if (!source) return "?";
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export interface AvatarProps {
  name: string;
  email?: string;
  size?: number;
  showStatus?: boolean;
  status?: UserStatus;
  className?: string;
}

export function Avatar({
  name,
  email,
  size = 32,
  showStatus = false,
  status = "active",
  className,
}: AvatarProps) {
  return (
    <div className={cn("relative inline-block shrink-0", className)}>
      <span
        className="inline-flex items-center justify-center rounded-full border border-line-strong bg-surface-raised font-bold tracking-[0.02em] text-ink select-none"
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
        title={name || email}
        aria-label={name || email || "User avatar"}
      >
        {getInitials(name, email)}
      </span>
      {showStatus && (
        <span
          className={cn(
            "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-bg",
            STATUS_DOTS[status] || "bg-success-text"
          )}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
