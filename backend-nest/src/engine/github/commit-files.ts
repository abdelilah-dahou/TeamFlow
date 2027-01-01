import type { ProjectFile, RefusedFile } from '../code/read-answer.js';
import { GitHubError, hideToken } from './errors.js';
import { planFiles, verificationFile, type PlannedFile } from './plan-files.js';
import { branchHead, fileId, readTree, type Tree } from './read.js';
import type { Repository } from './repository.js';
import { commitAuthor, type CommitAuthor } from './settings.js';

export interface FileChange {
  branch: string;
  /** Where a new branch starts. The repository's main branch when left out. */
  base?: string;
  files: readonly ProjectFile[];
  message: string;
  author: Partial<CommitAuthor>;
  /** The id of the workflow step. It is written in the commit, so that the same step never commits twice. */
  stepId: string;
  /** The commit the agent read before it wrote. Files changed since then are not overwritten. */
  readAt?: string;
  /** The text of TeamFlow's own test run, to add it when the project has none. */
  verificationWorkflow?: string;
}

export interface CommitResult {
  branch: string;
  /** The commit made, or the latest one when nothing changed. */
  sha: string;
  committed: boolean;
  /** Whether a file of the agent is new or changed, and not only TeamFlow's own test run. */
  hasAgentFiles: boolean;
  written: string[];
  refused: RefusedFile[];
}

const RESTARTS = 3;
const FILES_PER_CALL = 100;
const CHARACTERS_PER_CALL = 2_000_000;
const COMMITS_SEARCHED = 100;
const STEP_LINE = 'TeamFlow-Step: ';

/** The commit this step already made, when it runs again after its answer was lost. */
async function commitOfStep({ client, at }: Repository, head: string, stepId: string) {
  const { data } = await client.repos.listCommits({ ...at, sha: head, per_page: COMMITS_SEARCHED });
  return data.find(({ commit }) => commit.message.trimEnd().split('\n').at(-1) === STEP_LINE + stepId);
}

function inParts(files: readonly PlannedFile[]): PlannedFile[][] {
  const parts: PlannedFile[][] = [[]];
  let characters = 0;
  for (const file of files) {
    const part = parts.at(-1)!;
    const full = part.length === FILES_PER_CALL || characters + file.content.length > CHARACTERS_PER_CALL;
    if (part.length && full) {
      parts.push([file]);
      characters = file.content.length;
    } else {
      part.push(file);
      characters += file.content.length;
    }
  }
  return parts.filter((part) => part.length);
}

/** Half an emoji becomes a question mark: GitHub accepts whole characters only. */
const wholeCharacters = (text: string) => Buffer.from(text, 'utf8').toString('utf8');

/** GitHub makes the files together with the tree: one call for many files, not one for each. */
async function writeTree({ client, at }: Repository, base: string, files: readonly PlannedFile[]): Promise<string> {
  let sha = base;
  for (const part of inParts(files)) {
    const tree = part.map(({ path, mode, content }) => ({ path, mode, type: 'blob' as const, content: wholeCharacters(content) }));
    sha = (await client.git.createTree({ ...at, base_tree: sha, tree })).data.sha;
  }
  return sha;
}

/** Whole files are written, so a file someone else changed meanwhile would lose that change. */
function refuseOverwriting(before: Tree, now: Tree, files: readonly ProjectFile[], branch: string): void {
  const changed = files.filter(({ path }) => before.files.get(path)?.sha !== now.files.get(path)?.sha).map(({ path }) => path);
  if (changed.length) {
    throw new GitHubError('branch_moved', `Someone changed ${changed.slice(0, 5).join(', ')} on ${branch} during the run; nothing was committed.`);
  }
}

/** Moves the branch to the commit, never by force. False when the branch moved meanwhile. */
async function moveBranch(repository: Repository, branch: string, from: string | null, sha: string): Promise<boolean> {
  const { client, at } = repository;
  try {
    if (from) await client.git.updateRef({ ...at, ref: `heads/${branch}`, sha, force: false });
    else await client.git.createRef({ ...at, ref: `refs/heads/${branch}`, sha });
    return true;
  } catch (error) {
    if (!(error instanceof GitHubError) || ![409, 422].includes(error.status)) throw error;
    const now = await branchHead(repository, branch);
    if (now === sha) return true;
    if (now === from && !/fast.forward|already exists/i.test(error.message)) throw error;
    return false;
  }
}

/** Once: the result, or null when the branch moved. `seen` is the state the agent's files are based on. */
async function attempt(repository: Repository, change: FileChange, seen: { tree?: Tree }): Promise<CommitResult | null> {
  const { client, at } = repository;
  const { branch, files, stepId } = change;
  const base = change.base ?? repository.defaultBranch;
  const head = await branchHead(repository, branch);
  // Without the branch, its commit may be merged already.
  const start = head ?? (await branchHead(repository, base));
  if (!start) {
    throw new GitHubError('refused', `${repository.fullName} has no commit on ${base} yet. Add a first file, for example a README, and try again.`);
  }
  const done = await commitOfStep(repository, start, stepId);
  // A step that ran before answers from the same state, and so with the same words.
  const parent = done ? done.parents[0].sha : start;
  const tree = await readTree(repository, parent);
  if (!done && seen.tree) refuseOverwriting(seen.tree, tree, files, branch);
  seen.tree ??= tree;

  const plan = await planFiles(repository, tree, files);
  const toCommit = [...plan.files, ...verificationFile(tree, change.verificationWorkflow)];
  const hasAgentFiles = plan.files.some(({ path, content }) => tree.files.get(path)?.sha !== fileId(content));
  const result = { branch, hasAgentFiles, written: toCommit.map(({ path }) => path), refused: plan.refused };
  if (done) return { ...result, sha: done.sha, committed: true };
  const newTree = await writeTree(repository, tree.sha, toCommit);
  if (newTree === tree.sha) return { ...result, sha: parent, committed: false };

  const message = `${hideToken(change.message, repository.token, repository.deps.env)}\n\n${STEP_LINE}${stepId}`;
  const author = commitAuthor(repository.deps.env, change.author);
  const { data } = await client.git.createCommit({ ...at, message, tree: newTree, parents: [parent], author });
  return (await moveBranch(repository, branch, head, data.sha)) ? { ...result, sha: data.sha, committed: true } : null;
}

/**
 * Commits an agent's files to a branch, which is created when needed. When someone else moves
 * the branch meanwhile, it starts again from there, unless they changed the same files.
 * Running it again with the same stepId gives the same answer and no second commit.
 */
export async function commitFiles(repository: Repository, change: FileChange): Promise<CommitResult> {
  const seen = { tree: change.readAt ? await readTree(repository, change.readAt) : undefined };
  for (let restarts = 0; restarts <= RESTARTS; restarts++) {
    const result = await attempt(repository, change, seen);
    if (result) return result;
  }
  throw new GitHubError('branch_moved', `${change.branch} kept moving during the run; nothing was committed.`);
}
