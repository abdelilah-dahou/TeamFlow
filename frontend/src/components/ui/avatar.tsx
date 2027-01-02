import * as React from "react";
import { cn } from "@/lib/utils";
import type { UserStatus } from "@/lib/types";

const STATUS_DOTS: Record<UserStatus, string> = {
  active: "bg-success-text",
  offline: "bg-line-strong",
  pending: "bg-warning-text",
  disabled: "bg-red",
};

export function getInitials(name: string, email = ""): string {
  const source = name?.trim() || email;
  if (!source) return "?";
  // "Cleopatra (AI)" is C and L, not "C(".
  const parts = source
    .replace(/\(.*?\)/g, " ")
    .split(/[\s@._-]+/)
    .filter(Boolean);
  if (!parts.length) return source.slice(0, 2).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export interface AvatarProps {
  name: string;
  email?: string;
  size?: number;
  showStatus?: boolean;
  status?: UserStatus;
  /** People are round and AI agents are square, so a board shows at a glance who does what. */
  isAi?: boolean;
  className?: string;
}

export function Avatar({ name, email, size = 32, showStatus = false, status = "active", isAi = false, className }: AvatarProps) {
  return (
    <span className={cn("relative inline-block shrink-0 align-middle leading-none", className)}>
      <span
        className={cn(
          "inline-flex select-none items-center justify-center border font-semibold text-ink",
          isAi ? "rounded-sm border-ink-muted bg-surface" : "rounded-full border-line bg-surface-raised"
        )}
        style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36) }}
        title={name || email}
        aria-hidden="true"
      >
        {getInitials(name, email)}
      </span>
      {showStatus && (
        <span
          className={cn("absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface", STATUS_DOTS[status])}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
