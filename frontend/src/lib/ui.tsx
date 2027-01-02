import React from "react";
import type { HumanRole, Priority, Role, TaskStatus, TaskType, UserStatus } from "./types";
import { Sparkles, Bug, CheckSquare, Bot, UserRound } from "lucide-react";
import { cn } from "./utils";

export { Avatar, getInitials as initials } from "@/components/ui/avatar";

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

/** The stages in their order, with names short enough to stand beside each other. */
export const STAGES = TASK_COLUMNS.map((value) => ({ value, label: value === "qa" ? "QA" : TASK_STATUS_LABELS[value] }));

export const TASK_TYPE_STYLES: Record<TaskType, { label: string; icon: React.ReactNode; style: string }> = {
  feature: {
    label: "Feature",
    icon: <Sparkles className="inline h-3.5 w-3.5" aria-hidden="true" />,
    style: "bg-surface-raised text-ink-muted border-line",
  },
  bug: {
    label: "Bug",
    icon: <Bug className="inline h-3.5 w-3.5" aria-hidden="true" />,
    style: "bg-red-soft text-red-text border-red-line",
  },
  task: {
    label: "Task",
    icon: <CheckSquare className="inline h-3.5 w-3.5" aria-hidden="true" />,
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

/** Tells people and AI agent seats apart. Only accounts flagged as agents are AI. */
export function AgentTypeBadge({ role, isAi = false }: { role?: Role; isAi?: boolean }) {
  const Icon = isAi ? Bot : UserRound;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-caption font-medium text-ink-muted">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{isAi ? "AI agent" : role === "ceo" ? "CEO" : "Person"}</span>
    </span>
  );
}

const PRIORITY_BARS: Record<Priority, number> = { low: 1, medium: 2, high: 3, urgent: 3 };

/** How urgent a ticket is, as bars that fill up. Only what cannot wait is red. */
export function PriorityMark({ priority, showLabel = true }: { priority: Priority; showLabel?: boolean }) {
  const { label } = PRIORITY_STYLES[priority];
  const urgent = priority === "urgent";
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-caption font-medium", urgent ? "text-red-text" : "text-ink-muted")}
      title={`Priority: ${label.toLowerCase()}`}
    >
      <span className="inline-flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <span
            key={bar}
            className={cn("w-[3px] rounded-full", urgent ? "bg-red" : bar <= PRIORITY_BARS[priority] ? "bg-ink" : "bg-line-strong/50")}
            style={{ height: 3 + bar * 3 }}
          />
        ))}
      </span>
      <span className={showLabel ? undefined : "sr-only"}>{label}</span>
    </span>
  );
}

/** What kind of ticket it is. */
export function TaskTypeMark({ type }: { type: TaskType }) {
  const { icon, label } = TASK_TYPE_STYLES[type];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap text-caption font-medium", type === "bug" ? "text-red-text" : "text-ink-muted")}>
      {icon}
      <span>{label}</span>
    </span>
  );
}

/** A dot and a word. The word carries the meaning, the colour only helps to scan. */
export function StatusDot({ dot, children, className }: { dot: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-caption font-medium text-ink", className)}>
      <span className={cn("h-2 w-2 shrink-0 rounded-full", dot)} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

/** Where a ticket stands. */
export function TaskStatusDot({ status }: { status: TaskStatus }) {
  return <StatusDot dot={STATUS_DOT[status]}>{TASK_STATUS_LABELS[status]}</StatusDot>;
}

/** A day as people write it: "4 Jan", with the year when it is another one. */
export function shortDay(value: string): string {
  const day = new Date(value);
  const year = day.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year });
}

/** A day and a time: "4 Jan, 14:05". */
export function dayAndTime(value: string): string {
  const time = new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${shortDay(value)}, ${time}`;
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
