import React from "react";
import type { HumanRole, Priority, Role, TaskStatus, TaskType, UserStatus } from "./types";
import { Sparkles, Bug, CheckSquare, Crown, Bot, UserRound } from "lucide-react";

export const ROLE_LABELS: Record<Role, string> = {
  ceo: "CEO",
  admin: "Admin",
  member: "Member",
  pm: "Product manager",
  tech_lead: "Tech lead",
  backend: "Backend engineer",
  frontend: "Frontend engineer",
  devops: "DevOps engineer",
  qa: "QA engineer",
  designer: "UI/UX designer",
  seo: "SEO specialist",
};

/** Roles a person can be given. Specialist roles belong to AI agent seats. */
export const HUMAN_ROLE_OPTIONS: { value: HumanRole; label: string; description: string }[] = [
  { value: "member", label: "Member", description: "Works on the projects they are added to" },
  { value: "admin", label: "Admin", description: "Manages projects, people and workspace settings" },
  { value: "ceo", label: "CEO", description: "Owns the workspace, including billing and admins" },
];

/** Label for a role, marking AI agent seats as such. */
export function roleLabel(role: Role | null | undefined, isAi = false): string {
  const label = (role && ROLE_LABELS[role]) || role || ROLE_LABELS.member;
  return isAi ? `AI ${label.replace(/^[A-Z](?=[a-z]+( |$))/, (first) => first.toLowerCase())}` : label;
}

/** A role is a category, not a status, so the chart keeps it neutral: the label tells roles apart. */
const ROLE_BADGE = "bg-surface-raised text-ink-muted border-line";

export const ROLE_COLORS: Record<Role, string> = {
  ceo: ROLE_BADGE,
  pm: ROLE_BADGE,
  tech_lead: ROLE_BADGE,
  backend: ROLE_BADGE,
  frontend: ROLE_BADGE,
  devops: ROLE_BADGE,
  qa: ROLE_BADGE,
  designer: ROLE_BADGE,
  seo: ROLE_BADGE,
  admin: ROLE_BADGE,
  member: ROLE_BADGE,
};

export const USER_STATUS_STYLES: Record<UserStatus, { label: string; dot: string; badge: string }> = {
  active: { label: "Active", dot: "bg-success-text", badge: "bg-success-soft text-success-text border-success-text/35" },
  offline: { label: "Offline", dot: "bg-line-strong", badge: "bg-surface-raised text-ink-muted border-line" },
  pending: { label: "Pending approval", dot: "bg-warning-text", badge: "bg-warning-soft text-warning-text border-warning-text/35" },
  disabled: { label: "Disabled", dot: "bg-red-hover", badge: "bg-red-soft text-red-text border-red-line" },
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  qa: "QA / ready for test",
  done: "Done",
};

export const TASK_COLUMNS: TaskStatus[] = [
  "todo",
  "in_progress",
  "in_review",
  "qa",
  "done",
];

export const TASK_TYPE_STYLES: Record<TaskType, { label: string; icon: React.ReactNode; style: string }> = {
  feature: {
    label: "Feature",
    icon: <Sparkles className="h-3.5 w-3.5 inline text-ink-muted" />,
    style: "bg-surface-raised text-ink-muted border-line",
  },
  bug: {
    label: "Bug",
    icon: <Bug className="h-3.5 w-3.5 inline text-ink-muted" />,
    style: "bg-red-soft text-red-text border-red-line",
  },
  task: {
    label: "Task",
    icon: <CheckSquare className="h-3.5 w-3.5 inline text-ink-muted" />,
    style: "bg-surface-raised text-ink border-line",
  },
};

export const PRIORITY_STYLES: Record<Priority, { label: string; style: string }> = {
  low: { label: "Low", style: "bg-surface-raised text-ink-muted border-line" },
  medium: { label: "Medium", style: "bg-info-soft text-info-text border-info-text/35" },
  high: { label: "High", style: "bg-warning-soft text-warning-text border-warning-text/35 font-semibold" },
  urgent: { label: "Critical", style: "bg-red-soft text-red-text border-red-line font-bold" },
};

export const STATUS_DOT: Record<TaskStatus, string> = {
  todo: "bg-line-strong",
  in_progress: "bg-warning-text animate-pulse motion-reduce:animate-none",
  in_review: "bg-info-text animate-pulse motion-reduce:animate-none",
  qa: "bg-ink-muted animate-pulse motion-reduce:animate-none",
  done: "bg-success-text",
};

export function initials(name: string, email = ""): string {
  const source = name?.trim() || email;
  if (!source) return "?";
  const parts = source.split(/[\s@.]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function Avatar({
  name,
  email,
  size = 32,
  showStatus = false,
  status = "active",
}: {
  name: string;
  email?: string;
  size?: number;
  showStatus?: boolean;
  status?: UserStatus;
  isAi?: boolean;
}) {
  return (
    <div className="relative inline-block shrink-0">
      <span
        className="inline-flex items-center justify-center rounded-full border border-line-strong bg-surface-raised font-bold tracking-[0.02em] text-ink"
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}
        title={name || email}
      >
        {initials(name, email)}
      </span>
      {showStatus && (
        <span
          className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-bg ${USER_STATUS_STYLES[status]?.dot || "bg-success-text"}`}
        />
      )}
    </div>
  );
}

/** Tells people and AI agent seats apart. Only accounts flagged as agents are AI. */
export function AgentTypeBadge({ role, isAi = false }: { role?: Role; isAi?: boolean }) {
  if (!isAi && role === "ceo") {
    return (
      <span className="inline-flex items-center gap-1 text-caption font-semibold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm whitespace-nowrap">
        <Crown className="h-3.5 w-3.5 inline" />
        <span>Human · CEO</span>
      </span>
    );
  }
  if (!isAi) {
    return (
      <span className="inline-flex items-center gap-1 text-caption font-semibold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm whitespace-nowrap">
        <UserRound className="h-3.5 w-3.5 inline" />
        <span>Human</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-caption font-semibold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm whitespace-nowrap">
      <Bot className="h-3.5 w-3.5 inline" />
      <span>AI agent</span>
    </span>
  );
}

export function Badge({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-sm px-2 py-0.5 text-caption font-semibold border ${className}`}
    >
      {children}
    </span>
  );
}
