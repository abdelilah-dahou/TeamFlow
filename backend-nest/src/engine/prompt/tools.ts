import { ticketBranch } from '../code/read-answer.js';
import { canCheck, runStaticChecks } from '../code/static-checks.js';
import type { EngineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import { branchHead, readFile, readTree } from '../github/read.js';
import { openProjectRepository, type Repository } from '../github/repository.js';
import { detectDirectives } from '../registry/mentions.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';

/** Something that was done before the agent answers. */
export type ToolRun = {
  /** The model is told the names; saved answers depend on them. */
  name: string;
  /** What really happened, for people. Missing when the name only describes how the agent should think. */
  output?: string;
};

export interface ToolRequest {
  ticket: { id: number; title: string; projectId: number };
  /** The repository linked to the project, or "". */
  githubRepo: string;
  role: string;
  prompt: string;
  /** How many texts about the project the agent is given. */
  contextCount: number;
}

const FILES_CHECKED = 40;
const READ_TOGETHER = 10;
const PUSHING_ROLES = new Set(['backend', 'frontend', 'tech_lead']);

type Look = (repository: Repository) => Promise<string>;

async function latestCommit({ client, at, defaultBranch }: Repository): Promise<string> {
  const { data } = await client.repos.listCommits({ ...at, sha: defaultBranch, per_page: 1 });
  if (!data.length) return `${defaultBranch} has no commit yet.`;
  const [{ sha, commit }] = data;
  return `Latest commit on ${defaultBranch}: ${sha.slice(0, 7)} ${neutralizeUntrustedMarkdown(commit.message.split('\n')[0])}`;
}

/** The quick checks, on the ticket's branch, or on the main branch while it has none. */
const checkFiles = (ownBranch: string): Look => async (repository) => {
  const ownHead = await branchHead(repository, ownBranch);
  const branch = ownHead ? ownBranch : repository.defaultBranch;
  const head = ownHead ?? (await branchHead(repository, branch));
  if (!head) return 'The repository has no commit yet, so nothing was checked.';
  const tree = await readTree(repository, head);
  const paths = [...tree.files.keys()].filter(canCheck);
  const chosen = paths.slice(0, FILES_CHECKED);
  const files = [];
  for (let i = 0; i < chosen.length; i += READ_TOGETHER) {
    const part = chosen.slice(i, i + READ_TOGETHER);
    files.push(...(await Promise.all(part.map(async (path) => ({ path, content: await readFile(repository, tree, path) })))));
  }
  const read = files.filter((file): file is { path: string; content: string } => file.content !== null);
  const limit = paths.length > chosen.length ? ` Only ${chosen.length} of ${paths.length} files were checked.` : '';
  return `On ${branch}: ${runStaticChecks(read).output}.${limit}`;
};

const branchState = (role: string, branch: string): Look => async (repository) => {
  if (!PUSHING_ROLES.has(role)) return `Not pushed: the ${role} seat does not push branches.`;
  return (await branchHead(repository, branch))
    ? `Nothing to push: ${branch} is on GitHub already, where agents commit to it directly.`
    : 'Nothing to push: this ticket has no branch yet.';
};

/** Reads GitHub for an agent. A problem there is an answer too; it does not stop the run. */
export async function runTools(deps: EngineDeps, request: ToolRequest): Promise<ToolRun[]> {
  const { ticket, githubRepo, role, prompt, contextCount } = request;
  let opened: Promise<Repository> | undefined;
  const look = async (name: string, work: Look): Promise<ToolRun> => {
    try {
      opened ??= openProjectRepository(deps, ticket.projectId);
      return { name, output: await work(await opened) };
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;
      return { name, output: `Not done: ${neutralizeUntrustedMarkdown(error.message)}` };
    }
  };

  const branch = ticketBranch(ticket);
  const asked = detectDirectives(prompt);
  const done: ToolRun[] = [];
  if (asked.has('pull')) done.push(await look('git_pull', latestCommit));
  if (asked.has('build')) done.push(await look('run_project_build', checkFiles(branch)));
  if (asked.has('push')) done.push(await look('git_push', branchState(role, branch)));

  if (role === 'pm') done.push({ name: 'wbs_decomposition_and_risk_matrix' });
  if (role === 'tech_lead' || role === 'backend') {
    done.push({ name: 'pgvector_rag_query', output: `Retrieved ${contextCount} chunks from vector store` });
  }
  if (role === 'backend') {
    const output = githubRepo ? `Linked repository: ${githubRepo}.` : 'No repository is linked to this project; pull requests are unavailable.';
    done.push({ name: 'repository_status', output });
  }
  if (role === 'qa') done.push(await look('run_static_checks', checkFiles(branch)));
  return done;
}
