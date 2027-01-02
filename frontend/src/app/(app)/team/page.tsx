"use client";

import { useState } from "react";
import Link from "next/link";
import { agentRunsAreOn, peoplePage } from "@/lib/agent-runs";
import { useAuth } from "@/lib/auth";
import {
  useInviteMemberMutation,
  useRemoveMemberMutation,
  useTeamMembers,
  useUpdateMemberRoleMutation,
} from "@/lib/queries";
import TeamLoading from "./loading";
import type { HumanRole, InvitedMember, User } from "@/lib/types";
import {
  Avatar,
  ROLE_COLORS,
  USER_STATUS_STYLES,
  AgentTypeBadge,
  HUMAN_ROLE_OPTIONS,
  roleLabel,
} from "@/lib/ui";
import { isCustomAgent } from "@/lib/custom-agents";
import { AiAccessNotice } from "@/components/AiAccessNotice";
import { CustomAgentModal } from "@/components/CustomAgentModal";
import { InvitationLinkModal } from "@/components/InvitationLinkModal";
import { Button, buttonVariants } from "@/components/ui/button";
import { Bot, CalendarDays, UserPlus, Target, Edit2, X, Loader2, MailPlus } from "lucide-react";
import { fieldClasses } from "@/components/ui/input";

export default function TeamPage() {
  const { user } = useAuth();
  const { data: members = [], isLoading: loading } = useTeamMembers();
  const inviteMember = useInviteMemberMutation();
  const updateRole = useUpdateMemberRoleMutation();
  const removeMember = useRemoveMemberMutation();
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invited, setInvited] = useState<InvitedMember | null>(null);
  const [editingMember, setEditingMember] = useState<User | null>(null);
  const [editRole, setEditRole] = useState<HumanRole>("member");
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  // "new", or the user id of the agent being edited
  const [agentDialog, setAgentDialog] = useState<"new" | number | null>(null);

  // Invite Form state
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<HumanRole>("member");

  const isOwner = user?.role === "ceo";
  const canManage = isOwner || user?.role === "admin";

  // Admins manage members; only the CEO manages CEO and Admin seats.
  const canEdit = (m: User) =>
    canManage && !m.is_ai_agent && m.id !== user?.id && (isOwner || m.role === "member");

  function openEditor(m: User) {
    setEditingMember(m);
    setEditRole((m.role as HumanRole) || "member");
    setConfirmRemoval(false);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    try {
      const answer = await inviteMember.mutateAsync({
        email: newEmail.trim(),
        name: newName.trim() || undefined,
        role: newRole,
      });
      setInvited(answer);
      setShowInviteModal(false);
      setNewEmail("");
      setNewName("");
      setNewRole("member");
    } catch {
      // The mutation already reported the error.
    }
  }

  async function handleUpdateRole() {
    if (!editingMember) return;
    try {
      await updateRole.mutateAsync({ userId: editingMember.id, role: editRole });
      setEditingMember(null);
    } catch {
      // The mutation already reported the error.
    }
  }

  async function handleRemove() {
    if (!editingMember) return;
    if (!confirmRemoval) {
      setConfirmRemoval(true);
      return;
    }
    try {
      await removeMember.mutateAsync(editingMember.id);
      setEditingMember(null);
    } catch {
      // The mutation already reported the error.
    }
  }

  if (loading) {
    return <TeamLoading />;
  }

  const peopleCount = members.filter((m) => !m.is_ai_agent).length;
  const aiAgentsCount = members.length - peopleCount;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-ink">
              {peoplePage()}
            </h1>
            <span className="text-xs font-bold text-ink-muted bg-surface-raised px-2.5 py-0.5 rounded-sm border border-line">
              {peopleCount} {peopleCount === 1 ? "person" : "people"} · {aiAgentsCount} {agentRunsAreOn() ? "AI agent" : "bot"}{aiAgentsCount !== 1 ? "s" : ""}
            </span>
          </div>
          <p className="text-xs text-ink-muted">
            People join this workspace by invitation.{" "}
            {agentRunsAreOn()
              ? "AI agents work on the tickets you assign and run."
              : aiAgentsCount > 0 && "A bot works on a ticket after you assign it and send it from that ticket."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {agentRunsAreOn() && (
            <Link href="/agents" className={buttonVariants({ variant: "secondary" })}>
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>AI contributions</span>
            </Link>
          )}
          {canManage && (
            <>
              {agentRunsAreOn() && (
                <Button variant="secondary" onClick={() => setAgentDialog("new")}>
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  <span>Add an AI agent</span>
                </Button>
              )}
              <Button onClick={() => setShowInviteModal(true)}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Invite a person</span>
              </Button>
            </>
          )}
        </div>
      </div>

      <AiAccessNotice />

      {/* Team Cards Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {members.map((m) => {
          const isAi = Boolean(m.is_ai_agent);
          const isInvited = m.membership_status === "invited";
          const statusInfo = USER_STATUS_STYLES[m.user_status || "active"];

          return (
            <div
              key={m.id}
              className={`flex flex-col justify-between rounded-card border p-5 transition hover:-translate-y-0.5 ${
                isAi
                  ? "border-line bg-surface hover:border-line-strong"
                  : "bg-surface border-line "
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={m.name} email={m.email} size={42} showStatus={!isInvited} status={m.user_status} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-ink text-sm">{m.name || m.email}</span>
                      </div>
                      <div className="truncate text-xs text-ink-muted font-mono">{m.email}</div>
                    </div>
                  </div>
                  <AgentTypeBadge role={m.role} isAi={isAi} />
                </div>

                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className={`inline-block text-caption font-bold px-2 py-0.5 rounded-sm border ${ROLE_COLORS[m.role] || "bg-surface-raised text-ink border-line"}`}>
                    {roleLabel(m.role, isAi)}
                  </span>
                  {isInvited && (
                    <span className="inline-flex items-center gap-1 text-caption font-bold text-warning-text bg-warning-soft px-2 py-0.5 rounded-sm border border-warning-text/35">
                      <MailPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      Invitation pending
                    </span>
                  )}
                </div>

                {m.bio && (
                  <p className="text-xs text-ink-muted line-clamp-2 mb-3 leading-relaxed">
                    {m.bio}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-line flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  {isInvited ? (
                    <span className="text-caption font-semibold text-ink-muted">Not joined yet</span>
                  ) : (
                    <>
                      <span className={`h-2 w-2 rounded-full ${statusInfo.dot}`} />
                      <span className="text-caption font-semibold text-ink">{statusInfo.label}</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-caption text-ink-muted font-medium flex items-center gap-1">
                    <Target className="h-3.5 w-3.5 text-ink-muted" />
                    <span><strong className="text-ink">{m.open_tasks_count ?? 0}</strong> open</span>
                  </span>
                  {agentRunsAreOn() && isAi && m.agent_key && (
                    <Link
                      href={`/agents/${encodeURIComponent(m.agent_key)}`}
                      aria-label={`Contributions of ${m.name}`}
                      className="text-caption text-ink hover:underline font-bold ml-1 flex items-center gap-1"
                    >
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Work</span>
                    </Link>
                  )}
                  {canManage && isCustomAgent(m) && (
                    <button
                      onClick={() => setAgentDialog(m.id)}
                      aria-label={`Edit ${m.name}`}
                      className="text-caption text-ink hover:underline font-bold ml-1 cursor-pointer flex items-center gap-1"
                    >
                      <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canEdit(m) && (
                    <button
                      onClick={() => openEditor(m)}
                      className="text-caption text-ink hover:underline font-bold ml-1 cursor-pointer flex items-center gap-1"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      <span>Manage</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {agentDialog !== null && (
        <CustomAgentModal
          userId={agentDialog === "new" ? undefined : agentDialog}
          onClose={() => setAgentDialog(null)}
        />
      )}

      {invited && <InvitationLinkModal invited={invited} onClose={() => setInvited(null)} />}

      {/* Invite Member Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-md rounded-modal bg-surface-overlay p-6 shadow-modal border border-line animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <h2 className="text-base font-bold text-ink flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-ink-muted" />
                <span>Invite a person</span>
              </h2>
              <button onClick={() => setShowInviteModal(false)} className="text-ink-muted hover:text-ink cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleInvite} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Email address *</label>
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="member@company.com"
                  className={fieldClasses}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Full name</label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Sarah Connor"
                  className={fieldClasses}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Workspace role *</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as HumanRole)}
                  className={fieldClasses}
                >
                  {HUMAN_ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value} disabled={option.value !== "member" && !isOwner}>
                      {option.label} — {option.description}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-caption text-ink-muted">
                  You get a link to copy and send them. They make their account with it, or sign in and accept.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className={buttonVariants({ variant: "ghost" })}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviteMember.isPending}
                  className={buttonVariants()}
                >
                  {inviteMember.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Create invitation</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-sm rounded-modal bg-surface-overlay p-6 shadow-modal border border-line space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                {editingMember.name || editingMember.email}
              </h3>
              <button onClick={() => setEditingMember(null)} className="text-ink-muted hover:text-ink cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-ink-muted">{editingMember.email}</p>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Role in this workspace</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as HumanRole)}
                  className={fieldClasses}
                >
                  {HUMAN_ROLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value} disabled={option.value !== "member" && !isOwner}>
                      {option.label} — {option.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-line">
                <button
                  onClick={handleRemove}
                  disabled={removeMember.isPending}
                  className={`rounded-control px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                    confirmRemoval
                      ? "bg-red text-on-red hover:bg-red-hover"
                      : "text-red-text hover:bg-red-soft"
                  }`}
                >
                  {confirmRemoval
                    ? "Confirm removal"
                    : editingMember.membership_status === "invited"
                      ? "Cancel invitation"
                      : "Remove from workspace"}
                </button>
                <div className="flex gap-2">
                  <button
                    onClick={() => setEditingMember(null)}
                    className="px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleUpdateRole}
                    disabled={updateRole.isPending || editRole === editingMember.role}
                    className={buttonVariants({ size: "sm" })}
                  >
                    Save role
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
