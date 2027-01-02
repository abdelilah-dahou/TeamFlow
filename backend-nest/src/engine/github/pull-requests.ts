import { GitHubError, hideToken } from './errors.js';
import { branchHead } from './read.js';
import type { Repository } from './repository.js';

const LONGEST_TITLE = 256;
const LONGEST_BODY = 60_000;

export interface PullRequest {
  number: number;
  url: string;
  title: string;
  /** False when somebody or something else had opened it before. */
  opened: boolean;
}

/** For GitHub: without tokens, and no longer than it accepts. */
function outgoing({ token, deps }: Repository, text: string, longest: number): string {
  const characters = Array.from(hideToken(text, token, deps.env));
  return characters.length <= longest ? characters.join('') : `${characters.slice(0, longest - 1).join('')}…`;
}

/** The open pull request of a branch, or a closed one with exactly its latest commit. */
async function existingPullRequest(repository: Repository, branch: string, base: string, text: string): Promise<PullRequest | null> {
  const { client, at } = repository;
  const { data } = await client.pulls.list({ ...at, head: `${at.owner}:${branch}`, base, state: 'all', per_page: 100 });
  let found = data.find(({ state }) => state === 'open');
  if (!found && data.length) {
    const head = await branchHead(repository, branch);
    found = data.find((pull) => pull.head.sha === head);
  }
  // With exactly this text it was opened by an earlier try of the same step, whose answer was lost.
  return found ? { number: found.number, url: found.html_url, title: found.title, opened: found.body === text } : null;
}

/** Opens a pull request, or finds the one the branch already has: one per branch, however often this runs. */
export async function openPullRequest(
  repository: Repository,
  wanted: { title: string; body: string; branch: string; base?: string },
): Promise<PullRequest> {
  const { client, at } = repository;
  const { branch, base = repository.defaultBranch } = wanted;
  const body = outgoing(repository, wanted.body, LONGEST_BODY);
  const existing = await existingPullRequest(repository, branch, base, body);
  if (existing) return existing;
  try {
    const { data } = await client.pulls.create({
      ...at,
      head: branch,
      base,
      title: outgoing(repository, wanted.title, LONGEST_TITLE),
      body,
    });
    return { number: data.number, url: data.html_url, title: data.title, opened: true };
  } catch (error) {
    if (!(error instanceof GitHubError) || error.status !== 422) throw error;
    // The same step may be running twice at this moment.
    const opened = await existingPullRequest(repository, branch, base, body);
    if (opened) return opened;
    throw error;
  }
}

/** Posts a report once per step. */
export async function commentOnPullRequest(repository: Repository, number: number, body: string, stepId: string): Promise<void> {
  const { client, at } = repository;
  const mark = `<!-- teamflow-step: ${stepId} -->`;
  const comments = await client.paginate(client.issues.listComments, { ...at, issue_number: number, per_page: 100 });
  if (comments.some((comment) => comment.body?.endsWith(mark))) return;
  await client.issues.createComment({ ...at, issue_number: number, body: `${outgoing(repository, body, LONGEST_BODY)}\n\n${mark}` });
}

export interface MergeResult {
  merged: boolean;
  /** GitHub's merge commit, "" when not merged or not reported. Never the approved commit itself. */
  sha: string;
  /** Why it was not merged, for the ticket. */
  reason: string;
  /** When GitHub merged it, if it was merged before this look at it. */
  mergedAt?: Date;
}

const notMerged = (reason: string): MergeResult => ({ merged: false, sha: '', reason });

interface Approved {
  number: number;
  sha: string;
  base?: string;
}

/** What is certain without merging: it is merged already, or cannot be. Null when it can be merged now. */
export async function findMerge(repository: Repository, approved: Approved): Promise<MergeResult | null> {
  const { client, at } = repository;
  const { number, sha, base = repository.defaultBranch } = approved;
  if (!sha) return notMerged('No approved commit was recorded for this release; nothing was merged.');
  const { data: pull } = await client.pulls.get({ ...at, pull_number: number });
  if (pull.base.ref !== base) return notMerged(`Pull request #${number} goes into ${pull.base.ref}, not ${base}; nothing was merged.`);
  if (pull.head.sha !== sha) {
    return notMerged(
      `The branch ${pull.head.ref} moved since it was approved (expected ${sha.slice(0, 7)}, found ${pull.head.sha.slice(0, 7)}); nothing was merged.`,
    );
  }
  if (pull.merged) {
    const mergedAt = pull.merged_at ? new Date(pull.merged_at) : undefined;
    return { merged: true, sha: pull.merge_commit_sha ?? '', reason: '', mergedAt };
  }
  return pull.state === 'open' ? null : notMerged(`Pull request #${number} is closed; nothing was merged.`);
}

/** Merges exactly the approved commit, or nothing. One that is merged already counts as merged. */
export async function mergePullRequest(repository: Repository, approved: Approved): Promise<MergeResult> {
  const known = await findMerge(repository, approved);
  if (known) return known;
  const { client, at } = repository;
  const { number, sha } = approved;
  try {
    const { data } = await client.pulls.merge({ ...at, pull_number: number, sha, merge_method: 'merge' });
    return { merged: true, sha: data.sha ?? '', reason: '' };
  } catch (error) {
    // 405: conflicts or rules of the repository; 409: the branch moved just now.
    if (error instanceof GitHubError && [405, 409].includes(error.status)) {
      // Or another copy of this step merged it a moment ago.
      const now = await findMerge(repository, approved);
      if (now?.merged) return now;
      return notMerged(`GitHub refused to merge PR #${number}: ${error.message}`);
    }
    throw error;
  }
}
