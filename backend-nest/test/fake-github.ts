import { encryptIntegrationSecret } from '../src/engine/crypto/integration-secrets.js';
import type { FileChange } from '../src/engine/github/commit-files.js';
import type { GitHubError } from '../src/engine/github/errors.js';
import { openProjectRepository } from '../src/engine/github/repository.js';

// The fake GitHub of the comparison with Python: real Git repositories behind GitHub's REST calls.
const fakesModule = new URL('../../parity/lib/fakes.mjs', import.meta.url).href;
export const TOKEN = 'parity-token';
export const NOW = new Date('2026-01-01T00:00:00Z');
export const BRANCH = 'feat/ticket-7-totals';

type Answer = { status: number; headers?: Record<string, string>; body?: unknown };
/** Looks at each call before GitHub gets it, and may answer instead or fail. */
export type Before = (call: string, body: any, headers: Headers) => Answer | void;

// Each Git command is a process, and a busy Windows computer needs long to start one.
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

let count = 0;
const logged: string[] = [];

/** What a test may look at and change. Reset before every test. */
export const github = {
  fakes: undefined as any,
  calls: [] as string[],
  before: (() => {}) as Before,
  /** GitHub does what this call says, but its answer never arrives. */
  loseAnswerOf: '',
  /** What was recorded for the calendars of the agents, also twice. */
  contributions: [] as any[],
};

beforeAll(async () => {
  const { Fakes } = await import(fakesModule);
  github.fakes = await new Fakes().start();
});
afterAll(() => github.fakes.stop());
beforeEach(() => {
  Object.assign(github, { calls: [], before: () => {}, loseAnswerOf: '', contributions: [] });
  logged.length = 0;
  for (const level of ['debug', 'info', 'log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...text) => void logged.push(text.map(String).join(' ')));
  }
});
afterEach(() => {
  vi.restoreAllMocks();
  expect(logged).toEqual([]);
});

const watchedFetch: typeof fetch = async (input, init) => {
  const { pathname } = new URL(String(input));
  const call = `${init?.method} ${decodeURIComponent(pathname).replace(/^\/github-api(\/repos\/[^/]+\/[^/]+)?/, '')}`;
  github.calls.push(call);
  const answer = github.before(call, init?.body ? JSON.parse(String(init.body)) : undefined, new Headers(init?.headers));
  if (answer) return Response.json(answer.body ?? {}, { status: answer.status, headers: answer.headers });
  const real = await fetch(input, init);
  if (call !== github.loseAnswerOf) return real;
  github.loseAnswerOf = '';
  throw new TypeError('fetch failed');
};

const env = () => ({
  GITHUB_API_URL: `${github.fakes.local}/github-api`,
  GIT_AUTHOR_NAME: 'Agents',
  GIT_AUTHOR_EMAIL: 'agents@example.invalid',
  INTEGRATION_ENCRYPTION_KEY: 'a key for tests',
  AGENT_PROTECTED_REPOS: 'example-org/platform',
});

/** A project of a workspace that saved this token. */
export function depsFor(githubRepo: string | null, token = TOKEN, more: Record<string, string> = {}, integration = {}) {
  const all = { ...env(), ...more };
  const githubIntegration = {
    organizationId: 1,
    isEnabled: true,
    githubOrg: '',
    githubToken: encryptIntegrationSecret(token, all, { organizationId: 1, field: 'github_token' }),
    ...integration,
  };
  const db = {
    project: { findUnique: async () => (githubRepo === null ? null : { githubRepo, organization: { githubIntegration } }) },
    contribution: { createMany: async ({ data }: any) => void github.contributions.push(...data) },
  };
  return { db: db as any, fetch: watchedFetch, env: all, now: () => NOW };
}

export async function newRepository(files: Record<string, string> = { 'README.md': '# Shop\n', 'app/totals.py': 'old\n' }) {
  const store = github.fakes.store;
  const raw = store.create(`parity-owner/shop-${++count}`, { files });
  const repository = await openProjectRepository(depsFor(raw.name), 1);
  github.calls = [];
  /** Someone else commits to the branch. */
  const push = (branch: string, entries: object[]) => {
    const parent = store.resolve(raw, `refs/heads/${branch}`);
    const sha = store.writeCommit(raw, { message: 'By a person', tree: store.writeTree(raw, parent, entries), parents: [parent] });
    store.git(raw.dir, ['update-ref', `refs/heads/${branch}`, sha]);
    return sha;
  };
  const log = (branch = BRANCH) => store.snapshot(raw.name).branches[branch]?.commits as string[] | undefined;
  const file = (path: string, branch = BRANCH) => store.file(raw, branch, path);
  return { repository, raw, push, log, file };
}

export const change = (more: Partial<FileChange> = {}): FileChange => ({
  branch: BRANCH,
  files: [{ path: 'app/totals.py', content: 'new' }],
  message: 'feat(backend): totals [ticket #7]',
  author: { name: 'Marcus', email: 'marcus@example.test' },
  stepId: 'step-1',
  ...more,
});

export const failure = (work: Promise<unknown>) => work.then(() => { throw new Error('It worked.'); }, (error: GitHubError) => error);
