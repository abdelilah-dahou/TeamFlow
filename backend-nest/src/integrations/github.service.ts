import { HttpException, Injectable } from '@nestjs/common';
import type { GitHubIntegration } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { gitHubAccount, platformGitHub, type GitHubAccount } from './github-account.js';
import { checked, gitHubSettings, gitHubToken } from './settings-input.js';
import { lock, preview, unlock } from './stored-secret.js';

const failed = (status: number, detail: string) => new HttpException({ ok: false, detail }, status);

const savedToken = ({ githubToken, organizationId }: GitHubIntegration) =>
  unlock(githubToken, process.env, { organizationId, field: 'github_token' });

const accountColumns = (account: GitHubAccount, currentOrg: string) => ({
  accountLogin: account.login,
  accountName: account.name,
  accountAvatarUrl: account.avatarUrl,
  accountType: account.type,
  publicReposCount: account.publicRepos,
  ...(!currentOrg && { githubOrg: account.login }),
});

/** The GitHub account a workspace lets its agents use. */
@Injectable()
export class GitHubService {
  constructor(private prisma: PrismaService) {}

  async read(organizationId: number) {
    const answer = this.show(await this.row(organizationId));
    const platform = platformGitHub(process.env);
    return {
      ...answer,
      github_org: answer.github_org || platform.org,
      // People only learn that the operator's token is there, never a part of it.
      ...(!answer.github_token_configured && platform.token && { github_token_configured: true, is_env_configured: true }),
    };
  }

  async connect(organizationId: number, body: unknown) {
    const input = checked(gitHubSettings, body);
    const githubToken = lock(input.github_token, process.env, { organizationId, field: 'github_token' });
    const { id } = await this.row(organizationId);
    const saved = await this.prisma.gitHubIntegration.update({
      where: { id },
      data: {
        githubToken,
        githubOrg: input.github_org,
        defaultVisibility: input.default_visibility,
        autoInit: input.auto_init,
        includeCiWorkflow: input.include_ci_workflow,
        isEnabled: input.is_enabled,
      },
    });
    const token = savedToken(saved) || platformGitHub(process.env).token;
    const { account } = token ? await gitHubAccount({ fetch, env: process.env }, token) : { account: null };
    return this.show(account ? await this.remember(saved, account) : saved);
  }

  async test(organizationId: number, body: unknown) {
    const { github_token: given } = checked(gitHubToken, body);
    const row = await this.row(organizationId);
    const token = given || savedToken(row) || platformGitHub(process.env).token;
    if (!token) {
      throw failed(400, 'No GitHub Personal Access Token configured. Please provide a valid PAT.');
    }

    const result = await gitHubAccount({ fetch, env: process.env }, token);
    if (!result.account) {
      // Not 401: the web app would take that as "your own session has ended".
      if (result.status === 401) {
        throw failed(400, 'GitHub refused this token (401). Check that it is valid and has not expired.');
      }
      throw failed(502, result.status ? `GitHub answered with an error (${result.status}).` : 'GitHub could not be reached.');
    }
    const { account } = result;
    // A token that is only tried out says nothing about the one that is saved.
    if (!given) await this.remember(row, account);
    return {
      ok: true,
      message: `Successfully connected to GitHub as @${account.login} (${account.name})!`,
      account: {
        login: account.login,
        name: account.name,
        avatar_url: account.avatarUrl,
        type: account.type,
        public_repos: account.publicRepos,
        html_url: account.htmlUrl,
      },
    };
  }

  private remember({ id, githubOrg }: GitHubIntegration, account: GitHubAccount) {
    return this.prisma.gitHubIntegration.update({ where: { id }, data: accountColumns(account, githubOrg) });
  }

  private async row(organizationId: number) {
    await this.prisma.gitHubIntegration.createMany({ data: { organizationId }, skipDuplicates: true });
    return this.prisma.gitHubIntegration.findUniqueOrThrow({ where: { organizationId } });
  }

  private show(row: GitHubIntegration) {
    const token = savedToken(row);
    return {
      id: row.id,
      organization: row.organizationId,
      github_token_configured: Boolean(token),
      github_token_preview: preview(token),
      github_org: row.githubOrg,
      default_visibility: row.defaultVisibility,
      auto_init: row.autoInit,
      include_ci_workflow: row.includeCiWorkflow,
      is_enabled: row.isEnabled,
      account_login: row.accountLogin,
      account_name: row.accountName,
      account_avatar_url: row.accountAvatarUrl,
      account_type: row.accountType,
      public_repos_count: row.publicReposCount,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    };
  }
}
