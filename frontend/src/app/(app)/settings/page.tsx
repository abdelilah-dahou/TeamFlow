"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useEffect } from "react";
import { apiErrorDetail, apiFetch, isTooMany, setTokens } from "@/lib/api";
import { useQueryParam } from "@/lib/hooks";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { useAuth } from "@/lib/auth";
import { safeExternalHref } from "@/lib/safe-url";
import { Avatar, HUMAN_ROLE_OPTIONS, ROLE_COLORS, ROLE_LABELS, roleLabel } from "@/lib/ui";
import { usePasswordSignIn, useRegistrationMode } from "@/lib/registration";
import type { HumanRole, InvitedMember } from "@/lib/types";
import { toast } from "sonner";
import { useTheme } from "next-themes";
import {
  User,
  Shield,
  Building2,
  Download,
  Key,
  CheckCircle2,
  Send,
  MessageSquare,
  Plus,
  ArrowRightLeft,
  Users,
  FolderGit2,
  CheckSquare,
  Rocket,
  Sparkles,
  UserPlus,
  CreditCard,
  Layers,
  Loader2,
  ExternalLink,
  Sun,
  Moon,
  Laptop,
} from "lucide-react";
import {
  useCurrentOrganization,
  useOrganizations,
  useUpdateOrganizationMutation,
  useCreateOrganizationMutation,
  useSwitchOrganizationMutation,
  useLeaveOrganizationMutation,
  useInviteMemberMutation,
} from "@/lib/queries";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { InvitationLinkModal } from "@/components/InvitationLinkModal";
import { NoWayIn } from "@/components/auth/ClerkEntry";
import { ClerkSecurity } from "@/components/auth/ClerkSecurity";

interface SlackIntegrationResponse {
  webhook_configured?: boolean;
  default_channel?: string;
  devops_channel?: string;
  qa_channel?: string;
  seo_channel?: string;
  notify_on_ticket_assigned?: boolean;
  notify_on_deployment?: boolean;
  notify_on_qa_rejection?: boolean;
  notify_on_seo_drop?: boolean;
}

interface SlackTestResponse {
  ok: boolean;
  message?: string;
  detail?: string;
}

interface GitHubIntegrationResponse {
  github_token_configured?: boolean;
  github_token_preview?: string;
  github_org?: string;
  default_visibility?: "public" | "private";
  auto_init?: boolean;
  include_ci_workflow?: boolean;
  is_enabled?: boolean;
  account_login?: string;
  account_name?: string;
  account_avatar_url?: string;
  account_type?: string;
  public_repos_count?: number;
  is_env_configured?: boolean;
}

interface GitHubTestResponse {
  ok: boolean;
  message?: string;
  detail?: string;
  account?: {
    login: string;
    name: string;
    avatar_url: string;
    type: string;
    public_repos: number;
    html_url: string;
  };
}

const CLERK_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const TABS = ["profile", "security", "workspace", "integrations", "export"] as const;
type SettingsTab = (typeof TABS)[number];

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();

  // Profile Form
  const [name, setName] = useState(user?.name || "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [savingProfile, setSavingProfile] = useState(false);

  // Security / Password Form
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // Slack Integration Form
  const [slackWebhook, setSlackWebhook] = useState("");
  const [slackWebhookConfigured, setSlackWebhookConfigured] = useState(false);
  const [slackDefaultChannel, setSlackDefaultChannel] = useState("#general");
  const [slackDevopsChannel, setSlackDevopsChannel] = useState("#devops");
  const [slackQaChannel, setSlackQaChannel] = useState("#qa");
  const [slackSeoChannel, setSlackSeoChannel] = useState("#seo");
  const [notifyTicket, setNotifyTicket] = useState(true);
  const [notifyDeploy, setNotifyDeploy] = useState(true);
  const [notifyQa, setNotifyQa] = useState(true);
  const [notifySeo, setNotifySeo] = useState(true);
  const [savingSlack, setSavingSlack] = useState(false);
  const [testingSlack, setTestingSlack] = useState(false);

  // GitHub Integration Form
  const [githubToken, setGithubToken] = useState("");
  const [githubTokenConfigured, setGithubTokenConfigured] = useState(false);
  const [githubTokenPreview, setGithubTokenPreview] = useState("");
  const [githubOrg, setGithubOrg] = useState("");
  const [githubVisibility, setGithubVisibility] = useState<"public" | "private">("public");
  const [githubAutoInit, setGithubAutoInit] = useState(true);
  const [githubIncludeCi, setGithubIncludeCi] = useState(true);
  const [githubAccount, setGithubAccount] = useState<GitHubTestResponse["account"] | null>(null);
  const [savingGithub, setSavingGithub] = useState(false);
  const [testingGithub, setTestingGithub] = useState(false);

  // Active tab
  const [chosenTab, setActiveTab] = useState<SettingsTab | null>(null);
  // Other pages link to one tab with ?tab=.
  const linkedTab = useQueryParam("tab");
  const activeTab = chosenTab ?? TABS.find((tab) => tab === linkedTab) ?? "profile";

  const isWorkspaceOwner = user?.role === "ceo";
  const canManageWorkspace = isWorkspaceOwner || user?.role === "admin";

  // Multi-Tenant Organization Queries & State
  const { data: currentOrg } = useCurrentOrganization();
  const { data: orgsList = [], isLoading: orgsLoading } = useOrganizations();
  const updateOrgMutation = useUpdateOrganizationMutation();
  const createOrgMutation = useCreateOrganizationMutation();
  const switchOrgMutation = useSwitchOrganizationMutation();
  const leaveOrgMutation = useLeaveOrganizationMutation();
  const inviteMemberMutation = useInviteMemberMutation();
  const passwords = usePasswordSignIn();
  const mayFoundWorkspace = useRegistrationMode() === "open" || Boolean(user?.is_staff);
  const [invited, setInvited] = useState<InvitedMember | null>(null);

  const [workspaceNameDraft, setWorkspaceName] = useState<string | null>(null);
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");

  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<HumanRole>("member");

  // The saved name shows until the user starts editing it.
  const workspaceName = workspaceNameDraft ?? currentOrg?.name ?? user?.organization_name ?? "";

  const handleUpdateWorkspaceName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim()) return;
    try {
      await updateOrgMutation.mutateAsync({ name: workspaceName.trim() });
      await refreshUser();
    } catch {}
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      await createOrgMutation.mutateAsync({ name: newOrgName.trim() });
      setNewOrgName("");
      setShowCreateOrg(false);
      await refreshUser();
    } catch {}
  };

  const handleSwitchOrg = async (orgId: number) => {
    try {
      await switchOrgMutation.mutateAsync(orgId);
      await refreshUser();
    } catch {}
  };

  // Leaving also declines a pending invitation.
  const handleLeaveOrg = async (orgId: number) => {
    try {
      await leaveOrgMutation.mutateAsync(orgId);
      await refreshUser();
    } catch {}
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      const answer = await inviteMemberMutation.mutateAsync({
        email: inviteEmail.trim(),
        name: inviteName.trim() || undefined,
        role: inviteRole,
      });
      setInvited(answer);
      setInviteEmail("");
      setInviteName("");
      setShowInviteForm(false);
    } catch {}
  };

  useEffect(() => {
    apiFetch<SlackIntegrationResponse>("/integrations/slack/")
      .then((data) => {
        if (data) {
          setSlackWebhookConfigured(Boolean(data.webhook_configured));
          if (data.default_channel) setSlackDefaultChannel(data.default_channel);
          if (data.devops_channel) setSlackDevopsChannel(data.devops_channel);
          if (data.qa_channel) setSlackQaChannel(data.qa_channel);
          if (data.seo_channel) setSlackSeoChannel(data.seo_channel);
          if (data.notify_on_ticket_assigned !== undefined) setNotifyTicket(data.notify_on_ticket_assigned);
          if (data.notify_on_deployment !== undefined) setNotifyDeploy(data.notify_on_deployment);
          if (data.notify_on_qa_rejection !== undefined) setNotifyQa(data.notify_on_qa_rejection);
          if (data.notify_on_seo_drop !== undefined) setNotifySeo(data.notify_on_seo_drop);
        }
      })
      .catch(() => {});

    apiFetch<GitHubIntegrationResponse>("/integrations/github/")
      .then((res) => {
        if (res) {
          setGithubTokenConfigured(Boolean(res.github_token_configured));
          setGithubTokenPreview(res.github_token_preview || "");
          if (res.github_org) setGithubOrg(res.github_org);
          if (res.default_visibility) setGithubVisibility(res.default_visibility);
          if (res.auto_init !== undefined) setGithubAutoInit(res.auto_init);
          if (res.include_ci_workflow !== undefined) setGithubIncludeCi(res.include_ci_workflow);
          if (res.account_login) {
            setGithubAccount({
              login: res.account_login,
              name: res.account_name || res.account_login,
              avatar_url: res.account_avatar_url || "",
              type: res.account_type || "User",
              public_repos: res.public_repos_count || 0,
              html_url: `https://github.com/${res.account_login}`,
            });
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch("/auth/me/", {
        method: "PATCH",
        body: { name, avatar_url: avatarUrl, bio },
      });
      await refreshUser();
      toast.success("Profile updated");
    } catch {
      toast.error("Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      const result = await apiFetch<{ access?: string; refresh?: string }>("/auth/change-password/", {
        method: "POST",
        body: { old_password: oldPassword, new_password: newPassword },
      });
      // Other sessions were signed out; keep this browser signed in with its new session.
      if (result?.access) setTokens(result.access, result.refresh);
      toast.success("Password changed. Other sessions were signed out.");
      setOldPassword("");
      setNewPassword("");
    } catch (err) {
      toast.error(
        isTooMany(err)
          ? apiErrorDetail(err, "")
          : "Failed to change password. Please check your current password."
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveSlack = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSlack(true);
    try {
      await apiFetch("/integrations/slack/connect/", {
        method: "POST",
        body: {
          ...(slackWebhook.trim() ? { webhook_url: slackWebhook.trim() } : {}),
          default_channel: slackDefaultChannel,
          devops_channel: slackDevopsChannel,
          qa_channel: slackQaChannel,
          seo_channel: slackSeoChannel,
          notify_on_ticket_assigned: notifyTicket,
          notify_on_deployment: notifyDeploy,
          notify_on_qa_rejection: notifyQa,
          notify_on_seo_drop: notifySeo,
          is_enabled: true,
        },
      });
      setSlackWebhookConfigured(Boolean(slackWebhook.trim()) || slackWebhookConfigured);
      setSlackWebhook("");
      toast.success("Slack integration settings saved");
    } catch {
      toast.error("Failed to save Slack settings.");
    } finally {
      setSavingSlack(false);
    }
  };

  const handleTestSlack = async () => {
    setTestingSlack(true);
    try {
      const res = await apiFetch<SlackTestResponse>("/integrations/slack/test/", { method: "POST" });
      if (res.ok) {
        toast.success(res.message || "Test Slack message delivered");
      } else {
        toast.error("Slack test failed: " + (res.detail || "Unable to deliver"));
      }
    } catch (err) {
      toast.error("Slack test error: " + String(err));
    } finally {
      setTestingSlack(false);
    }
  };

  const handleSaveGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGithub(true);
    try {
      const payload: Record<string, string | boolean> = {
        github_org: githubOrg.trim(),
        default_visibility: githubVisibility,
        auto_init: githubAutoInit,
        include_ci_workflow: githubIncludeCi,
        is_enabled: true,
      };
      if (githubToken.trim()) {
        payload.github_token = githubToken.trim();
      }
      const res = await apiFetch<GitHubIntegrationResponse>("/integrations/github/connect/", {
        method: "POST",
        body: payload,
      });
      setGithubTokenConfigured(Boolean(res.github_token_configured));
      setGithubTokenPreview(res.github_token_preview || "");
      if (res.account_login) {
        setGithubAccount({
          login: res.account_login,
          name: res.account_name || res.account_login,
          avatar_url: res.account_avatar_url || "",
          type: res.account_type || "User",
          public_repos: res.public_repos_count || 0,
          html_url: `https://github.com/${res.account_login}`,
        });
      }
      setGithubToken("");
      toast.success("GitHub workspace integration saved");
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "Failed to save GitHub settings.");
    } finally {
      setSavingGithub(false);
    }
  };

  const handleTestGithub = async () => {
    setTestingGithub(true);
    try {
      const payload: Record<string, string> = {};
      if (githubToken.trim()) payload.github_token = githubToken.trim();
      const res = await apiFetch<GitHubTestResponse>("/integrations/github/test/", {
        method: "POST",
        body: payload,
      });
      if (res.ok && res.account) {
        setGithubAccount(res.account);
        setGithubOrg(res.account.login);
        toast.success(res.message || `Connected to GitHub as @${res.account.login}!`);
      } else {
        toast.error("GitHub test failed: " + (res.detail || "Unable to connect"));
      }
    } catch (err) {
      toast.error("GitHub test error: " + ((err instanceof Error && err.message) || String(err)));
    } finally {
      setTestingGithub(false);
    }
  };

  const handleExportData = async (format: "json" | "csv") => {
    try {
      const data = await apiFetch<unknown>(`/projects/`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `teamflow_workspace_export.${format}`;
      a.click();
      toast.success(`Exported workspace records as .${format}`);
    } catch {
      toast.error("Error exporting workspace data.");
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {invited && <InvitationLinkModal invited={invited} onClose={() => setInvited(null)} />}
      {/* Header */}
      <div className="border-b border-line pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">
          Account & workspace settings
        </h1>
        <p className="text-xs text-ink-muted mt-1">
          Manage your personal profile, appearance, authentication credentials, and workspace preferences.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto whitespace-nowrap border-b border-line">
        <button
          onClick={() => setActiveTab("profile")}
          className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === "profile"
              ? "border-b-2 border-red text-ink font-bold"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <User className="h-3.5 w-3.5" />
          <span>Profile & appearance</span>
        </button>
        <button
          onClick={() => setActiveTab("security")}
          className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === "security"
              ? "border-b-2 border-red text-ink font-bold"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Shield className="h-3.5 w-3.5" />
          <span>Security</span>
        </button>
        <button
          onClick={() => setActiveTab("workspace")}
          className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === "workspace"
              ? "border-b-2 border-red text-ink font-bold"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          <span>Workspace</span>
        </button>
        <button
          onClick={() => setActiveTab("integrations")}
          className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === "integrations"
              ? "border-b-2 border-red text-ink font-bold"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>Slack & integrations</span>
        </button>
        <button
          onClick={() => setActiveTab("export")}
          className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
            activeTab === "export"
              ? "border-b-2 border-red text-ink font-bold"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          <span>Data export</span>
        </button>
      </div>

      {/* Profile Tab */}
      {activeTab === "profile" && (
        <div className="space-y-6">
          {/* Theme & Appearance Card */}
          <div className="rounded-card border border-line bg-surface p-6">
            <h3 className="text-sm font-bold text-ink mb-1 flex items-center gap-2">
              <Sun className="h-4 w-4 text-warning-text" />
              <span>Apparence et mode d&apos;affichage</span>
            </h3>
            <p className="text-xs text-ink-muted mb-4">
              Basculez entre le mode clair et le mode sombre. L&apos;interface adapte instantanément ses contrastes.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl">
              <button
                type="button"
                onClick={() => {
                  setTheme("light");
                  toast.success("Mode clair activé");
                }}
                className={`p-4 rounded-control border flex flex-col items-start gap-2 text-left transition-all cursor-pointer ${
                  theme === "light"
                    ? "border-red bg-surface-raised text-ink"
                    : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Sun className="h-4 w-4 text-warning-text" />
                  <span className="text-xs font-bold">Mode clair</span>
                </div>
                <span className="text-caption text-ink-muted">Palette claire Carmin</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTheme("dark");
                  toast.success("Mode sombre activé");
                }}
                className={`p-4 rounded-control border flex flex-col items-start gap-2 text-left transition-all cursor-pointer ${
                  theme === "dark"
                    ? "border-red bg-surface-raised text-ink"
                    : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Moon className="h-4 w-4 text-ink-muted" />
                  <span className="text-xs font-bold">Mode sombre</span>
                </div>
                <span className="text-caption text-ink-muted">Palette sombre Carmin</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTheme("system");
                  toast.success("Thème système synchronisé");
                }}
                className={`p-4 rounded-control border flex flex-col items-start gap-2 text-left transition-all cursor-pointer ${
                  theme === "system"
                    ? "border-red bg-surface-raised text-ink"
                    : "border-line bg-surface text-ink hover:border-line-strong hover:bg-surface"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Laptop className="h-4 w-4 text-ink-muted" />
                  <span className="text-xs font-bold">Système</span>
                </div>
                <span className="text-caption text-ink-muted">Suit la préférence du système</span>
              </button>
            </div>
          </div>

          {/* Profile Form Card */}
          <div className="rounded-card border border-line bg-surface p-6">
            <form onSubmit={handleSaveProfile} className="space-y-5">
              <div className="flex items-center gap-4 pb-4 border-b border-line">
                <Avatar name={user?.name || ""} email={user?.email} size={54} showStatus={true} status="active" />
                <div>
                  <h3 className="text-sm font-bold text-ink">{user?.name || user?.email}</h3>
                  <span className={`inline-block text-caption font-bold px-2.5 py-0.5 rounded-sm border mt-1 ${ROLE_COLORS[user?.role || "member"]}`}>
                    {ROLE_LABELS[user?.role || "member"]}
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Full name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className={cn(fieldClasses, "max-w-md")}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Email address</label>
                <input
                  disabled
                  value={user?.email || ""}
                  className={cn(fieldClasses, "max-w-md font-mono")}
                />
                <span className="text-caption text-ink-muted mt-1 block">Email is your primary workspace login identifier.</span>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Avatar image URL</label>
                <input
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/photo.jpg"
                  className={cn(fieldClasses, "max-w-md")}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Bio / mission</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Brief description of your role responsibilities..."
                  className={cn(fieldClasses, "h-auto py-2 max-w-md")}
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className={buttonVariants()}
              >
                {savingProfile ? "Saving..." : "Save profile"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Security Tab */}
      {activeTab === "security" && (
        <div className="rounded-card border border-line bg-surface p-6">
          {!passwords && (CLERK_CONFIGURED ? <ClerkSecurity /> : <NoWayIn />)}
          {passwords && <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            <h3 className="text-sm font-bold text-ink mb-2 flex items-center gap-2">
              <Key className="h-4 w-4 text-ink-muted" />
              <span>Change password</span>
            </h3>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Current password</label>
              <input
                type="password"
                required
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className={fieldClasses}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">New password</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={fieldClasses}
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className={buttonVariants()}
            >
              {savingPassword ? "Updating..." : "Update password"}
            </button>
          </form>}
        </div>
      )}

      {/* Workspace Tab */}
      {activeTab === "workspace" && (
        <div className="space-y-6">
          {/* Workspace Info & Rename Card */}
          <div className="rounded-card border border-line bg-surface p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-line">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-control bg-surface-raised border border-line text-ink-muted">
                  <Building2 className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-ink">
                      {currentOrg?.name || user?.organization_name || "TeamFlow workspace"}
                    </h3>
                    <span className="text-caption font-bold px-2 py-0.5 rounded-sm bg-success-soft text-success-text border border-success-text/35">
                      Active workspace
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Tenant ID #{currentOrg?.id || user?.organization_id || "1"} • Created on{" "}
                    {currentOrg?.created_at ? new Date(currentOrg.created_at).toLocaleDateString() : "Active"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href="/billing"
                  className={buttonVariants({ variant: "secondary" })}
                >
                  <CreditCard className="h-3.5 w-3.5 text-ink-muted" />
                  <span>Manage subscription</span>
                </Link>
              </div>
            </div>

            <form onSubmit={handleUpdateWorkspaceName} className="mt-5 space-y-4 max-w-md">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Company / workspace name</label>
                <div className="flex items-center gap-2">
                  <input
                    disabled={!canManageWorkspace || updateOrgMutation.isPending}
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Enter workspace name"
                    className={fieldClasses}
                  />
                  {canManageWorkspace && (
                    <button
                      type="submit"
                      disabled={updateOrgMutation.isPending || !workspaceName.trim() || workspaceName === (currentOrg?.name || user?.organization_name)}
                      className={buttonVariants({ className: "shrink-0" })}
                    >
                      {updateOrgMutation.isPending ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <span>Rename</span>
                      )}
                    </button>
                  )}
                </div>
                {!canManageWorkspace && (
                  <p className="text-caption text-ink-muted mt-1">
                    Only CEO, tech lead, or admin can rename this workspace.
                  </p>
                )}
              </div>
            </form>
          </div>

          {/* Live Quotas & Resource Usage Grid */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Layers className="h-4 w-4 text-ink-muted" />
                  <span>Tenant resources & quotas</span>
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Live resource consumption for <span className="text-ink font-medium">{currentOrg?.name || user?.organization_name}</span>.
                </p>
              </div>
              <span className="text-caption font-bold px-2.5 py-1 rounded-sm bg-surface-raised text-ink-muted border border-line capitalize">
                {currentOrg?.subscription_tier || user?.organization_tier || "growth"} Plan
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Seats Metric */}
              <div className="p-4 rounded-control border border-line bg-bg space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5 font-bold text-ink">
                    <Users className="h-3.5 w-3.5 text-ink-muted" />
                    <span>Team seats</span>
                  </span>
                  <span className="font-mono text-ink">
                    {currentOrg?.metrics?.members_count ?? 1} / {currentOrg?.limits?.max_seats ?? 10}
                  </span>
                </div>
                <div className="w-full bg-surface-raised h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-red-hover h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((currentOrg?.metrics?.members_count ?? 1) /
                            (currentOrg?.limits?.max_seats || 10)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {/* Projects Metric */}
              <div className="p-4 rounded-control border border-line bg-bg space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5 font-bold text-ink">
                    <FolderGit2 className="h-3.5 w-3.5 text-success-text" />
                    <span>Projects</span>
                  </span>
                  <span className="font-mono text-ink">
                    {currentOrg?.metrics?.projects_count ?? 0} / {currentOrg?.limits?.max_projects ?? 20}
                  </span>
                </div>
                <div className="w-full bg-surface-raised h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-success-text h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((currentOrg?.metrics?.projects_count ?? 0) /
                            (currentOrg?.limits?.max_projects || 20)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {/* Tasks Metric */}
              <div className="p-4 rounded-control border border-line bg-bg space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5 font-bold text-ink">
                    <CheckSquare className="h-3.5 w-3.5 text-warning-text" />
                    <span>Tasks in flight</span>
                  </span>
                  <span className="font-mono text-ink">
                    {currentOrg?.metrics?.open_tasks_count ?? 0} open
                  </span>
                </div>
                <p className="text-caption text-ink-muted">
                  {currentOrg?.metrics?.tasks_count ?? 0} total tickets tracked
                </p>
              </div>

              {/* Deployments & SEO */}
              <div className="p-4 rounded-control border border-line bg-bg space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5 font-bold text-ink">
                    <Rocket className="h-3.5 w-3.5 text-info-text" />
                    <span>Deployments</span>
                  </span>
                  <span className="font-mono text-ink">
                    {currentOrg?.metrics?.deployments_count ?? 0}
                  </span>
                </div>
                <p className="text-caption text-ink-muted">
                  {currentOrg?.metrics?.seo_audits_count ?? 0} automated SEO audits
                </p>
              </div>
            </div>

            {/* Plan Feature Badges */}
            <div className="pt-2 border-t border-line flex flex-wrap gap-2 text-xs">
              {agentRunsAreOn() && (
                <span className={`px-2.5 py-1 rounded-control border flex items-center gap-1.5 ${
                  currentOrg?.limits?.ai_agent_swarm
                    ? "bg-red-soft border-red-line text-red-text"
                    : "bg-surface-raised border-line text-ink-muted"
                }`}>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>AI agent swarm: {currentOrg?.limits?.ai_agent_swarm ? "Enabled" : "Upgrade required"}</span>
                </span>
              )}

              {CLERK_CONFIGURED && (
                <span className="px-2.5 py-1 rounded-control border flex items-center gap-1.5 bg-surface-raised border-line text-ink-muted">
                  <Shield className="h-3.5 w-3.5" />
                  <span>SSO identity sync: {currentOrg?.limits?.dedicated_clerk_sso ? "Active" : "Disabled"}</span>
                </span>
              )}

              <span className={`px-2.5 py-1 rounded-control border flex items-center gap-1.5 ${
                currentOrg?.limits?.unlimited_traces
                  ? "bg-success-soft border-success-text/35 text-success-text"
                  : "bg-surface-raised border-line text-ink-muted"
              }`}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Run history: {currentOrg?.limits?.unlimited_traces ? "Unlimited" : "Standard"}</span>
              </span>
            </div>
          </div>

          {/* Multi-Tenant Switcher (All Workspaces) */}
          {/* Multi-Tenant Switcher (All Workspaces) */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <ArrowRightLeft className="h-4 w-4 text-ink-muted" />
                  <span>Workspaces & tenant switching</span>
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Switch context between different client or team workspaces without logging out.
                </p>
              </div>

              {mayFoundWorkspace && (
                <button
                  type="button"
                  onClick={() => setShowCreateOrg(!showCreateOrg)}
                  className={buttonVariants({ size: "sm" })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New workspace</span>
                </button>
              )}
            </div>

            {/* Create Workspace Form (Toggleable) */}
            {showCreateOrg && (
              <form onSubmit={handleCreateOrg} className="p-4 rounded-control border border-line bg-bg space-y-4 animate-in fade-in duration-200">
                <h4 className="text-xs font-bold flex items-center gap-1.5 text-ink">
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create a new multi-tenant workspace</span>
                </h4>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">Workspace name</label>
                  <input
                    required
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    placeholder="e.g. Acme Studio, Beta Launch, etc."
                    className={fieldClasses}
                  />
                  <p className="mt-1 text-caption text-ink-muted">
                    You become its CEO and keep your other workspaces. You can make three. New workspaces start on the Starter plan; upgrade from Billing.
                  </p>
                </div>
                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setShowCreateOrg(false)}
                    className="rounded-control border border-line bg-surface px-3 py-1.5 text-xs text-ink-muted hover:text-ink hover:bg-surface transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createOrgMutation.isPending || !newOrgName.trim()}
                    className={buttonVariants({ size: "sm" })}
                  >
                    {createOrgMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>Create & switch</span>
                  </button>
                </div>
              </form>
            )}

            {/* Organizations List */}
            <div className="divide-y divide-line rounded-control border border-line bg-surface overflow-hidden">
              {orgsLoading ? (
                <div className="p-6 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-ink-muted" />
                  <span>Loading available workspaces…</span>
                </div>
              ) : orgsList.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-muted">
                  No other workspaces found.
                </div>
              ) : (
                orgsList.map((org) => {
                  const isInvitation = org.membership_status === "invited";
                  const isCurrent = !isInvitation && (org.id === (currentOrg?.id || user?.organization) || Boolean(org.is_current));
                  return (
                    <div
                      key={org.id}
                      className="p-3.5 flex items-center justify-between hover:bg-surface transition gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`flex h-9 w-9 items-center justify-center rounded-control border text-xs font-bold shrink-0 ${
                          isCurrent
                            ? "bg-red-soft border-red-line text-red-text"
                            : "bg-surface-raised border-line text-ink-muted"
                        }`}>
                          {org.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-ink truncate">{org.name}</span>
                            <span className="text-caption font-bold px-1.5 py-0.2 rounded-sm bg-surface-raised text-ink-muted border border-line capitalize">
                              {org.subscription_tier}
                            </span>
                          </div>
                          <span className="text-caption text-ink-muted">
                            {org.role ? `You: ${roleLabel(org.role)}` : "No seat (platform staff)"}
                            {isInvitation && org.invited_by ? ` · invited by ${org.invited_by}` : ""}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {org.membership_status && (
                          <button
                            type="button"
                            onClick={() => handleLeaveOrg(org.id)}
                            disabled={leaveOrgMutation.isPending}
                            className={buttonVariants({ variant: "ghost", size: "sm" })}
                          >
                            {isInvitation ? "Decline" : "Leave"}
                          </button>
                        )}
                        {isCurrent ? (
                          <span className="inline-flex items-center gap-1 text-caption font-bold text-success-text bg-success-soft border border-success-text/35 px-3 py-1 rounded-control">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Current</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSwitchOrg(org.id)}
                            disabled={switchOrgMutation.isPending}
                            className={buttonVariants({ variant: "secondary", size: "sm" })}
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5 text-ink-muted" />
                            <span>{isInvitation ? "Accept" : "Switch"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Invite Team Member Form */}
          {canManageWorkspace && (
            <div className="rounded-card border border-line bg-surface p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-line pb-4">
                <div>
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <UserPlus className="h-4 w-4 text-ink-muted" />
                    <span>Invite team member</span>
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Invite people to <span className="text-ink font-medium">{currentOrg?.name || user?.organization_name}</span>.{agentRunsAreOn() && " AI agents are provided by the workspace."}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowInviteForm(!showInviteForm)}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{showInviteForm ? "Close form" : "Invite"}</span>
                </button>
              </div>

              {showInviteForm && (
                <form onSubmit={handleInviteMember} className="space-y-4 pt-1 animate-in fade-in duration-200 max-w-xl">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-ink">Email address</label>
                      <input
                        required
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="colleague@company.example"
                        className={fieldClasses}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-ink">Full name</label>
                      <input
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                        placeholder="e.g. Alex Morgan"
                        className={fieldClasses}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-ink">Workspace role</label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as HumanRole)}
                      className={fieldClasses}
                    >
                      {HUMAN_ROLE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value} disabled={option.value !== "member" && !isWorkspaceOwner}>
                          {option.label} — {option.description}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-caption text-ink-muted">
                      You get a link to copy and send them. They make their account with it, or sign in and accept.
                    </p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={inviteMemberMutation.isPending || !inviteEmail.trim()}
                      className={buttonVariants()}
                    >
                      {inviteMemberMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>Create invitation</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* Integrations Tab */}
      {activeTab === "integrations" && (
        <div className="space-y-6 max-w-3xl">
          {/* GitHub Workspace & DevOps Agent Integration */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-control bg-warning-soft border border-warning-text/35 text-warning-text">
                  <FolderGit2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <span>{agentRunsAreOn() ? "GitHub & autonomous DevOps integration" : "GitHub"}</span>
                    {agentRunsAreOn() && (
                      <span className="text-caption font-bold px-2 py-0.5 rounded-sm bg-warning-soft text-warning-text border border-warning-text/35">
                        DevOps agent
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {agentRunsAreOn()
                      ? "Empowers the DevOps agent to autonomously provision GitHub repositories, bootstrap CI/CD pipelines, and push branches."
                      : "Keeps this workspace's GitHub connection. Creating repositories and writing code is work of the built-in AI agents, which are switched off here."}
                  </p>
                </div>
              </div>

              {githubAccount ? (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-control bg-success-soft border border-success-text/35 text-success-text text-xs font-bold shrink-0">
                  {githubAccount.avatar_url && (
                    <Image src={githubAccount.avatar_url} alt={githubAccount.login} width={20} height={20} className="h-5 w-5 rounded-full" />
                  )}
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text" />
                  <span>@{githubAccount.login}</span>
                </div>
              ) : githubTokenConfigured ? (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-surface-raised border border-line text-ink-muted text-xs font-bold shrink-0">
                  <Key className="h-3.5 w-3.5 text-ink-muted" />
                  <span>{githubTokenPreview || "Token active"}</span>
                </div>
              ) : (
                <span className="text-caption font-bold text-ink-muted bg-surface-raised border border-line px-2.5 py-0.5 rounded-sm shrink-0">
                  Not connected
                </span>
              )}
            </div>

            {/* Live Verified Account Pill */}
            {githubAccount && (
              <div className="p-4 rounded-control border border-line bg-bg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  {githubAccount.avatar_url && (
                    <Image src={githubAccount.avatar_url} alt="" width={40} height={40} className="h-10 w-10 rounded-control border border-line" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink text-sm">{githubAccount.name}</span>
                      <span className="font-mono text-ink-muted">@{githubAccount.login}</span>
                      <span className="text-caption font-bold px-1.5 py-0.2 rounded-sm bg-surface-raised text-ink border border-line capitalize">
                        {githubAccount.type}
                      </span>
                    </div>
                    <p className="text-caption text-ink-muted mt-0.5">
                      {githubAccount.public_repos} public repositories • authenticated via personal access token
                    </p>
                  </div>
                </div>

                <a
                  href={safeExternalHref(githubAccount.html_url) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "secondary", size: "sm", className: "shrink-0 self-start sm:self-auto" })}
                >
                  <span>View GitHub profile</span>
                  <ExternalLink className="h-3.5 w-3.5 text-ink-muted" />
                </a>
              </div>
            )}

            <form onSubmit={handleSaveGithub} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  GitHub personal access token (PAT)
                </label>
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder={
                    githubTokenConfigured
                      ? `Token configured (${githubTokenPreview}) — enter new token to rotate`
                      : "ghp_... or gho_... (requires repo, workflow scopes)"
                  }
                  className={fieldClasses}
                />
                <p className="text-caption text-ink-muted mt-1">
                  Configure a token with <code className="text-ink-muted">repo</code> and <code className="text-ink-muted">workflow</code> scopes{agentRunsAreOn() && " so the DevOps agent can create repositories and push CI/CD configurations"}.
                </p>
              </div>

              {/* How a new repository is made, which only the built-in agents do. */}
              {agentRunsAreOn() && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-ink">
                        Default GitHub account or organization
                      </label>
                      <input
                        type="text"
                        value={githubOrg}
                        onChange={(e) => setGithubOrg(e.target.value)}
                        placeholder="Organization or user"
                        className={fieldClasses}
                      />
                      <p className="text-caption text-ink-muted mt-0.5">
                        Target account/organization where repositories will be created.
                      </p>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-ink">
                        Default repository visibility
                      </label>
                      <select
                        value={githubVisibility}
                        onChange={(e) => setGithubVisibility(e.target.value as "public" | "private")}
                        className={fieldClasses}
                      >
                        <option value="public">Public (open source)</option>
                        <option value="private">Private (restricted access)</option>
                      </select>
                      <p className="text-caption text-ink-muted mt-0.5">
                        New repositories will inherit this visibility by default.
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-line pt-3 flex flex-wrap gap-4 text-xs text-ink">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={githubAutoInit}
                        onChange={(e) => setGithubAutoInit(e.target.checked)}
                        className="rounded-sm border-line-strong accent-red focus:ring-focus"
                      />
                      <span>Auto-initialize README.md & .gitignore</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={githubIncludeCi}
                        onChange={(e) => setGithubIncludeCi(e.target.checked)}
                        className="rounded-sm border-line-strong text-warning-text focus:ring-focus"
                      />
                      <span>Inject DevOps GitHub Actions CI workflow (<code className="text-warning-text">ci.yml</code>)</span>
                    </label>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-line">
                <button
                  type="button"
                  onClick={handleTestGithub}
                  disabled={testingGithub || (!githubToken.trim() && !githubTokenConfigured)}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {testingGithub ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-warning-text" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5 text-warning-text" />
                  )}
                  <span>{testingGithub ? "Verifying…" : "Test GitHub connection"}</span>
                </button>

                <button
                  type="submit"
                  disabled={savingGithub}
                  className={buttonVariants()}
                >
                  {savingGithub ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>{savingGithub ? "Saving…" : "Save GitHub settings"}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Slack Workspace Integration Card */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-line pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-control bg-surface-raised border border-line text-ink-muted">
                <Send className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">Slack workspace integration</h3>
                <p className="text-xs text-ink-muted">
                  Receive live alerts in Slack channels for ticket assignments, deployments, QA gates, and SEO drops.
                </p>
              </div>
            </div>
            <span className="text-caption font-bold text-ink-muted bg-surface-raised border border-line px-2.5 py-0.5 rounded-sm">
              Incoming webhooks & events API
            </span>
          </div>

          <form onSubmit={handleSaveSlack} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Slack incoming webhook URL
              </label>
              <input
                type="url"
                value={slackWebhook}
                onChange={(e) => setSlackWebhook(e.target.value)}
                placeholder={slackWebhookConfigured ? "Webhook configured — enter a new URL to replace it" : "https://hooks.slack.com/services/T000/B000/XXXXXX"}
                className={fieldClasses}
              />
              <p className="text-caption text-ink-muted mt-1">
                {slackWebhookConfigured
                  ? "A webhook is configured. Enter a new URL only when you need to rotate it."
                  : "Create an incoming webhook in your Slack app to receive notifications."}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Default channel
                </label>
                <input
                  type="text"
                  value={slackDefaultChannel}
                  onChange={(e) => setSlackDefaultChannel(e.target.value)}
                  placeholder="#general"
                  className={fieldClasses}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  DevOps / deployments channel
                </label>
                <input
                  type="text"
                  value={slackDevopsChannel}
                  onChange={(e) => setSlackDevopsChannel(e.target.value)}
                  placeholder="#devops"
                  className={fieldClasses}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  QA alerts channel
                </label>
                <input
                  type="text"
                  value={slackQaChannel}
                  onChange={(e) => setSlackQaChannel(e.target.value)}
                  placeholder="#qa"
                  className={fieldClasses}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  SEO & performance channel
                </label>
                <input
                  type="text"
                  value={slackSeoChannel}
                  onChange={(e) => setSlackSeoChannel(e.target.value)}
                  placeholder="#seo"
                  className={fieldClasses}
                />
              </div>
            </div>

            <div className="border-t border-line pt-4 space-y-2.5">
              <label className="mb-1.5 block text-xs font-semibold text-ink">Notification triggers</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-ink">
                <label className="flex items-center gap-2 p-2 rounded-control bg-bg border border-line">
                  <input
                    type="checkbox"
                    checked={notifyTicket}
                    onChange={(e) => setNotifyTicket(e.target.checked)}
                    className="rounded-sm border-line-strong accent-red focus:ring-focus"
                  />
                  <span>Ticket assigned</span>
                </label>
                <label className="flex items-center gap-2 p-2 rounded-control bg-bg border border-line">
                  <input
                    type="checkbox"
                    checked={notifyDeploy}
                    onChange={(e) => setNotifyDeploy(e.target.checked)}
                    className="rounded-sm border-line-strong accent-red focus:ring-focus"
                  />
                  <span>Deployments & releases</span>
                </label>
                <label className="flex items-center gap-2 p-2 rounded-control bg-bg border border-line">
                  <input
                    type="checkbox"
                    checked={notifyQa}
                    onChange={(e) => setNotifyQa(e.target.checked)}
                    className="rounded-sm border-line-strong accent-red focus:ring-focus"
                  />
                  <span>QA decision gate rejections</span>
                </label>
                <label className="flex items-center gap-2 p-2 rounded-control bg-bg border border-line">
                  <input
                    type="checkbox"
                    checked={notifySeo}
                    onChange={(e) => setNotifySeo(e.target.checked)}
                    className="rounded-sm border-line-strong accent-red focus:ring-focus"
                  />
                  <span>SEO score anomalies</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-line">
              <button
                type="button"
                onClick={handleTestSlack}
                disabled={testingSlack || (!slackWebhook.trim() && !slackWebhookConfigured)}
                className={buttonVariants({ variant: "secondary" })}
              >
                <Send className="h-3.5 w-3.5 text-ink-muted" />
                <span>{testingSlack ? "Sending…" : "Send test notification"}</span>
              </button>

              <button
                type="submit"
                disabled={savingSlack}
                className={buttonVariants()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{savingSlack ? "Saving…" : "Save Slack settings"}</span>
              </button>
            </div>
          </form>
        </div>
        </div>
      )}

      {/* Export Tab */}
      {activeTab === "export" && (
        <div className="rounded-card border border-line bg-surface p-6 space-y-4 max-w-md">
          <h3 className="text-sm font-bold text-ink flex items-center gap-2">
            <Download className="h-4 w-4 text-ink-muted" />
            <span>Export workspace data</span>
          </h3>
          <p className="text-xs text-ink-muted leading-relaxed">
            Download your full project records, ticket logs, comments, and audit histories in standard portable formats.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => handleExportData("json")}
              className={buttonVariants()}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export as JSON</span>
            </button>
            <button
              onClick={() => handleExportData("csv")}
              className={buttonVariants({ variant: "secondary" })}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export as CSV</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
