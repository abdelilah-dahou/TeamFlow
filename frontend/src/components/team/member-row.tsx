import Link from "next/link";
import { CalendarDays, Pencil } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { User } from "@/lib/types";
import { Avatar, roleLabel, StatusDot, USER_STATUS_STYLES } from "@/lib/ui";

const INVITED = { dot: "bg-warning-text", label: "Invitation pending" };

interface MemberRowProps {
  member: User;
  /** Opens the settings of this person, or of an agent the workspace made itself. Without it there is no button. */
  onEdit?: () => void;
}

/** One person or agent: who it is, what it does here and how much it has to do. */
export function MemberRow({ member, onEdit }: MemberRowProps) {
  const isAi = Boolean(member.is_ai_agent);
  const name = member.name || member.email;
  const status = member.membership_status === "invited" ? INVITED : USER_STATUS_STYLES[member.user_status || "active"];
  const open = member.open_tasks_count ?? 0;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
      <Avatar name={member.name} email={member.email} size={36} isAi={isAi} />
      <div className="min-w-0 flex-1 basis-44">
        <p className="truncate text-sm font-semibold text-ink">{name}</p>
        {(!isAi || member.bio) && (
          <p className="truncate text-caption text-ink-muted" title={isAi ? member.bio : undefined}>
            {isAi ? member.bio : member.email}
          </p>
        )}
      </div>
      <div className="flex w-full items-center gap-x-4 pl-[52px] text-xs max-sm:flex-wrap sm:w-auto sm:pl-0">
        <span className="text-ink sm:w-36 lg:w-44">{isAi && member.role === "member" ? "AI agent" : roleLabel(member.role, isAi)}</span>
        <span className="sm:w-36">
          <StatusDot dot={status.dot}>{status.label}</StatusDot>
        </span>
        <span className="whitespace-nowrap text-ink-muted sm:w-28">
          <span className="tabular-nums text-ink">{open}</span> open {open === 1 ? "ticket" : "tickets"}
        </span>
      </div>
      <MemberActions name={name} agentKey={isAi ? member.agent_key : undefined} isAi={isAi} onEdit={onEdit} />
    </li>
  );
}

interface MemberActionsProps {
  name: string;
  /** Only an agent has one. */
  agentKey?: string | null;
  isAi: boolean;
  onEdit?: () => void;
}

function MemberActions({ name, agentKey, isAi, onEdit }: MemberActionsProps) {
  return (
    <div className="flex min-w-24 items-center justify-end gap-1 max-sm:w-full max-sm:justify-start max-sm:pl-10 max-sm:empty:hidden">
      {onEdit && (
        <Button variant="ghost" size="sm" aria-label={`${isAi ? "Edit" : "Manage"} ${name}`} onClick={onEdit}>
          {isAi && <Pencil className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />}
          <span>{isAi ? "Edit" : "Manage"}</span>
        </Button>
      )}
      {agentKey && (
        <Link
          href={`/agents/${encodeURIComponent(agentKey)}`}
          aria-label={`Work of ${name}`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <CalendarDays className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span>Work</span>
        </Link>
      )}
    </div>
  );
}
