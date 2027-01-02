"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ExternalLink, Plug } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { apiErrorDetail, apiFetch } from "@/lib/api";
import { safeExternalHref } from "@/lib/safe-url";
import { StatusDot } from "@/lib/ui";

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

/** How a new repository is made for a project. */
interface RepositoryDefaults {
  org: string;
  visibility: "public" | "private";
  autoInit: boolean;
  includeCi: boolean;
}

export function GitHubPanel() {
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

  useEffect(() => {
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
      toast.success("GitHub settings saved");
    } catch (err) {
      toast.error(apiErrorDetail(err, "The GitHub settings could not be saved."));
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
        toast.success(`Connected to GitHub as ${res.account.login}`);
      } else {
        toast.error(res.detail || "GitHub did not accept the token.");
      }
    } catch (err) {
      toast.error(apiErrorDetail(err, "GitHub did not accept the token."));
    } finally {
      setTestingGithub(false);
    }
  };

  return (
    <Panel
      title="GitHub & autonomous DevOps integration"
      description="With a token of yours, TeamFlow makes repositories for your projects and the DevOps agent puts branches in them."
      aside={
        <StatusDot dot={githubAccount || githubTokenConfigured ? "bg-success-text" : "bg-line-strong"} className="mt-1">
          {githubAccount ? githubAccount.login : githubTokenConfigured ? "Token saved" : "Not connected"}
        </StatusDot>
      }
    >
      <form onSubmit={handleSaveGithub} className="space-y-5">
        {githubAccount && <Account account={githubAccount} />}
        <Field
          label="Personal access token"
          hint={
            <>
              Make one on GitHub with the scopes <code className="font-mono">repo</code> and <code className="font-mono">workflow</code>.
            </>
          }
        >
          <Input
            type="password"
            autoComplete="off"
            value={githubToken}
            onChange={(e) => setGithubToken(e.target.value)}
            placeholder={githubTokenConfigured ? `Saved (${githubTokenPreview}). Type a new one to replace it.` : "ghp_…"}
          />
        </Field>
        <RepositoryFields
          value={{ org: githubOrg, visibility: githubVisibility, autoInit: githubAutoInit, includeCi: githubIncludeCi }}
          onOrg={setGithubOrg}
          onVisibility={setGithubVisibility}
          onAutoInit={setGithubAutoInit}
          onIncludeCi={setGithubIncludeCi}
        />
        <div className="flex flex-wrap gap-2 border-t border-line pt-5">
          <Button type="submit" isLoading={savingGithub}>
            Save GitHub settings
          </Button>
          <Button variant="secondary" onClick={handleTestGithub} isLoading={testingGithub} disabled={!githubToken.trim() && !githubTokenConfigured}>
            <Plug className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <span>Test GitHub connection</span>
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function Account({ account }: { account: NonNullable<GitHubTestResponse["account"]> }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface-sunken p-3">
      <div className="flex min-w-0 items-center gap-3">
        {account.avatar_url && <Image src={account.avatar_url} alt="" width={40} height={40} className="h-10 w-10 rounded-control" />}
        <div className="min-w-0 text-sm">
          <p className="truncate font-semibold text-ink">{account.name}</p>
          <p className="text-xs text-ink-muted">
            {account.login}, {account.public_repos} public repositories
          </p>
        </div>
      </div>
      <a
        href={safeExternalHref(account.html_url) ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ variant: "secondary", size: "sm" })}
      >
        <span>View on GitHub</span>
        <ExternalLink className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
      </a>
    </div>
  );
}

interface RepositoryFieldsProps {
  value: RepositoryDefaults;
  onOrg: (org: string) => void;
  onVisibility: (visibility: "public" | "private") => void;
  onAutoInit: (on: boolean) => void;
  onIncludeCi: (on: boolean) => void;
}

function RepositoryFields({ value, onOrg, onVisibility, onAutoInit, onIncludeCi }: RepositoryFieldsProps) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">New repositories</legend>
      <p className="mb-3 text-xs text-ink-muted">You choose again every time you make one.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Account or organization">
          <Input value={value.org} onChange={(e) => onOrg(e.target.value)} placeholder="Organization or user" />
        </Field>
        <Field label="Who can see them">
          <Select value={value.visibility} onChange={(e) => onVisibility(e.target.value as "public" | "private")}>
            <option value="public">Public: everybody</option>
            <option value="private">Private: only people you allow</option>
          </Select>
        </Field>
      </div>
      <div className="mt-2">
        <Checkbox label="Start with a README and a .gitignore" checked={value.autoInit} onChange={(e) => onAutoInit(e.target.checked)} />
        <Checkbox label="Add a GitHub Actions file that checks the code" checked={value.includeCi} onChange={(e) => onIncludeCi(e.target.checked)} />
      </div>
    </fieldset>
  );
}
