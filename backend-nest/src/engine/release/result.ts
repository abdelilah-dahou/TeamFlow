import { agentSpec } from '../registry/registry.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';

/** How a release ended, as the web app and the CLI read it. */
export interface ReleaseResult {
  merged: boolean;
  merge_mode: 'github_api' | 'none';
  /** GitHub's merge commit, "" when not merged or not reported. */
  merged_sha: string;
  detail: string;
  pr_url: string;
  ticket_moved_to_done: boolean;
  deployment: { ok?: boolean; configured?: boolean; deployment_id?: number; status?: string };
  deployment_status: 'in_progress' | 'not_configured' | 'failed' | 'skipped';
  deployment_detail: string;
}

export type DeploymentPart = Pick<ReleaseResult, 'deployment' | 'deployment_status' | 'deployment_detail'>;

/** What the approval's row holds while the release is at work: enough to go on after a crash. */
export type ReleaseProgress = Partial<ReleaseResult> & {
  phase: 'begun' | 'decided' | 'deploying' | 'deployed';
  /** The branch it was merged into. */
  base?: string;
  /** When the provider was asked. */
  asked_at?: string;
};

const SKIPPED: DeploymentPart = {
  deployment: {},
  deployment_status: 'skipped',
  deployment_detail: 'Deployment was skipped because the branch was not merged.',
};

export const UNCONFIRMED: DeploymentPart = {
  deployment: {},
  deployment_status: 'failed',
  deployment_detail: 'It could not be confirmed whether a deployment started. Check the deployments of the project before you start one.',
};

/** Fills in what a release that broke off left open. It never says "not merged" when nobody knows. */
export function finalResult(progress: ReleaseProgress | null, prUrl: string): ReleaseResult {
  const { phase, base: _base, asked_at: _askedAt, ...known }: Partial<ReleaseProgress> = progress ?? {};
  const stopped = 'The release stopped because of an internal error in TeamFlow.';
  const open = phase ? 'Check the pull request: it may be merged.' : 'Nothing was merged.';
  return {
    merged: false,
    merge_mode: 'none',
    merged_sha: '',
    detail: `${stopped} ${open}`,
    pr_url: prUrl,
    ticket_moved_to_done: false,
    ...(known.merged ? UNCONFIRMED : SKIPPED),
    ...known,
  };
}

/** The report on the ticket. */
export function releaseComment(result: ReleaseResult): string {
  const { name, role } = agentSpec('devops');
  const lines = [
    `**${name} - ${role}**\n`,
    '**Release step:**\n',
    `- **Merge mode:** \`${result.merge_mode}\``,
    ...(result.pr_url ? [`- **Pull request:** ${result.pr_url}`] : []),
    ...(result.merged_sha ? [`- **Merged SHA:** \`${result.merged_sha.slice(0, 7)}\``] : []),
    `- **Merge:** ${neutralizeUntrustedMarkdown(result.detail)}`,
    `- **Deployment:** ${neutralizeUntrustedMarkdown(result.deployment_detail)}`,
    `- **Ticket:** ${result.ticket_moved_to_done ? 'moved to Done' : 'left open for follow-up'}.`,
  ];
  return lines.join('\n');
}
