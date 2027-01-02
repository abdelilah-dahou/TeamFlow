"use client";

import { useState } from "react";
import Link from "next/link";
import { Bot, CalendarDays, UserPlus } from "lucide-react";
import { AiAccessNotice } from "@/components/AiAccessNotice";
import { CustomAgentModal } from "@/components/CustomAgentModal";
import { InvitationLinkModal } from "@/components/InvitationLinkModal";
import { InviteDialog } from "@/components/team/invite-dialog";
import { MemberDialog } from "@/components/team/member-dialog";
import { MemberRow } from "@/components/team/member-row";
import { Button, buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/lib/auth";
import { isCustomAgent } from "@/lib/custom-agents";
import { useTeamMembers } from "@/lib/queries";
import type { InvitedMember, User } from "@/lib/types";
import TeamLoading from "./loading";

const ALONE = "You are alone here. An owner or admin can invite the others you work with.";

/** A new agent, or the user id of the one being edited. */
type AgentChoice = "new" | number;
const idOf = (choice: AgentChoice): number | undefined => (choice === "new" ? undefined : choice);

export default function TeamPage() {
  const { user } = useAuth();
  const { data: members = [], isLoading, isError, refetch } = useTeamMembers();
  const [isInviting, setIsInviting] = useState(false);
  const [invited, setInvited] = useState<InvitedMember | null>(null);
  const [managed, setManaged] = useState<User | null>(null);
  const [agentDialog, setAgentDialog] = useState<AgentChoice | null>(null);

  const isOwner = user?.role === "ceo";
  const canManage = isOwner || user?.role === "admin";

  // Admins manage members; only the CEO manages CEO and Admin seats.
  const canManagePerson = (m: User) => canManage && m.id !== user?.id && (isOwner || m.role === "member");
  const editorOf = (m: User) => {
    if (m.is_ai_agent) return canManage && isCustomAgent(m) ? () => setAgentDialog(m.id) : undefined;
    return canManagePerson(m) ? () => setManaged(m) : undefined;
  };

  if (isLoading) return <TeamLoading />;
  if (isError && !members.length) return <LoadError what="The team" onRetry={() => void refetch()} />;

  const people = members.filter((m) => !m.is_ai_agent);
  const agents = members.filter((m) => m.is_ai_agent);

  return (
    <>
      <PageHeader
        title="People & AI agents"
        description="Everybody who can be given a ticket in this workspace."
        actions={
          <PageActions onInvite={canManage ? () => setIsInviting(true) : undefined} />
        }
      />
      <div className="mb-4 empty:hidden">
        <AiAccessNotice />
      </div>

      <Group id="people" title="People" count={people.length} text={people.length === 1 ? ALONE : undefined}>
        {people.map((m) => (
          <MemberRow key={m.id} member={m} onEdit={editorOf(m)} />
        ))}
      </Group>
      <Group
        id="agents"
        title="AI agents"
        count={agents.length}
        text="They work on the tickets you give them."
        action={
          canManage && (
            <Button variant="secondary" onClick={() => setAgentDialog("new")}>
              <Bot className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span>Add an AI agent</span>
            </Button>
          )
        }
      >
        {agents.map((m) => (
          <MemberRow key={m.id} member={m} onEdit={editorOf(m)} />
        ))}
      </Group>

      {agentDialog && <CustomAgentModal userId={idOf(agentDialog)} onClose={() => setAgentDialog(null)} />}
      {invited && <InvitationLinkModal invited={invited} onClose={() => setInvited(null)} />}
      {isInviting && (
        <InviteDialog
          isOwner={isOwner}
          onClose={() => setIsInviting(false)}
          onInvited={(answer) => {
            setInvited(answer);
            setIsInviting(false);
          }}
        />
      )}
      {managed && <MemberDialog member={managed} isOwner={isOwner} onClose={() => setManaged(null)} />}
    </>
  );
}

function PageActions({ onInvite }: { onInvite?: () => void }) {
  return (
    <>
      <Link href="/agents" className={buttonVariants({ variant: "ghost" })}>
        <CalendarDays className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        <span>AI contributions</span>
      </Link>
      {onInvite && (
        <Button onClick={onInvite}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>Invite a person</span>
        </Button>
      )}
    </>
  );
}

interface GroupProps {
  id: string;
  title: string;
  count: number;
  text?: string;
  action?: React.ReactNode;
  children: React.ReactNode[];
}

function Group({ id, title, count, text, action, children }: GroupProps) {
  return (
    <section aria-labelledby={`${id}-heading`} className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={`${id}-heading`} className="text-lg font-bold">
            {title} <span className="font-sans text-sm font-medium tabular-nums text-ink-muted">{count}</span>
          </h2>
          {text && <p className="text-xs text-ink-muted">{text}</p>}
        </div>
        {action}
      </div>
      {children.length > 0 && <ul className="divide-y divide-line rounded-card border border-line bg-surface">{children}</ul>}
    </section>
  );
}
