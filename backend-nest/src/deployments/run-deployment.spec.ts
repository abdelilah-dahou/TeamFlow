import { createHmac } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { checkFunctionData } from '../../test/function-data.js';
import type { EngineDeps } from '../engine/deps.js';
import { callbackUrlFor, DeploymentNotConfiguredError } from './provider.js';
import { providerCallback } from './provider-callback.js';
import { runDeployment, type DeploymentRequest } from './run-deployment.js';

const NOW = new Date('2026-01-02T03:04:05Z');
const SECRET = 'parity-hook';
const sign = (body: string, secret = SECRET) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

/** One deployment, id 41. Transactions wait for each other, as the row lock makes them do. */
function setup(env: Record<string, string>, row?: any, hook: () => Promise<any> = async () => ({ status: 202 })) {
  const store = { row: row && { id: 41, branch: 'main', environment: 'staging', durationSeconds: 0, finishedAt: null, ...row } };
  const deployment = {
    create: vi.fn(async ({ data }: any) => (store.row = { id: 41, durationSeconds: 0, finishedAt: null, ...data })),
    findUnique: vi.fn(async ({ where }: any) => (where.id === store.row?.id ? { ...store.row } : null)),
    update: vi.fn(async ({ data }: any) => ({ ...(store.row = { ...store.row, ...data }) })),
  };
  const contributions: any[] = [];
  /** Person 5 is Olivia, 10 is the DevOps agent. */
  const inside = {
    deployment, $queryRaw: async () => [], $executeRaw: async () => 1,
    user: { findFirst: async ({ where: { id, agentKey } }: any) => (id === 10 && agentKey.not === '' ? { id } : null) },
    contribution: { createMany: async ({ data }: any) => void contributions.push(...data) },
  };
  let last: Promise<unknown> = Promise.resolve();
  const $transaction = (work: any) => {
    const mine = last.then(() => work(inside));
    last = mine.catch(() => {});
    return mine;
  };
  const sent: any[] = [];
  const fetch = async (url: string, { body, headers, redirect }: any) => {
    sent.push({ url, body, headers, redirect });
    const { status, text = '' } = await hook();
    return new Response(status === 204 ? null : text, { status });
  };
  const deps = { db: { deployment, $transaction }, fetch, env, now: () => NOW } as unknown as EngineDeps;
  return { deps, store, sent, deployment, contributions };
}

const describeRow = (row: any) => ({
  status: row.status, commit_sha: row.commitSha, branch: row.branch, logs: row.logs,
  duration_seconds: row.durationSeconds, finished: row.finishedAt !== null,
});

/** The body as a provider sends it: a JSON object also names its deployment. */
function aboutDeployment(body: string, id = 41) {
  try {
    const parsed = JSON.parse(body);
    const isObject = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
    return isObject && !('deployment_id' in parsed) ? JSON.stringify({ ...parsed, deployment_id: id }) : body;
  } catch {
    return body;
  }
}

async function report(deps: EngineDeps, body: string, signature = sign(body), id = 41) {
  try {
    return { status: 200, body: await providerCallback(deps, id, Buffer.from(body), signature) };
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    return { status: error.getStatus(), body: error.getResponse() };
  }
}

const running = { status: 'in_progress', commitSha: '', logs: 'start\n', startedAt: new Date(NOW.getTime() - 90_000) };
const request: DeploymentRequest = {
  project: { id: 3, name: 'Shop', githubRepo: 'o/shop' }, environment: 'staging', branch: 'main', commitSha: '',
  actor: { id: 5, name: 'Olivia' }, organizationId: 1,
};
const env = { DEPLOY_HOOK_URL_STAGING: 'https://hook.test/x', DEPLOY_HOOK_SECRET: SECRET, DEPLOY_HOOK_WORKSPACE_ID: '1' };

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('the same answers as Python', () => {
  checkFunctionData('deployments', {
    // Python never asked for the id and ignored it, so its answers still count.
    provider_callback: async (given: string, signature: string, secret: string, before: any) => {
      const body = signature === 'right' ? aboutDeployment(given) : given;
      const { started_ago: ago = 90, commit_sha: commitSha, ...rest } = before;
      const { deps, store } = setup({ DEPLOY_HOOK_SECRET: secret }, { ...rest, commitSha, startedAt: new Date(NOW.getTime() - ago * 1000) });
      const answer = await report(deps, body, signature === 'right' ? sign(body, secret || 'none') : signature);
      return { ...answer, deployment: describeRow(store.row) };
    },
    start_deployment: async (asked: any, reply: any, settings: any) => {
      const timeouts = vi.spyOn(AbortSignal, 'timeout');
      timeouts.mockClear();
      const { deps, store, sent } = setup(
        { DEPLOY_HOOK_URL_STAGING: settings.hook ?? '', DEPLOY_HOOK_SECRET: settings.secret ?? '', DEPLOY_CALLBACK_BASE_URL: settings.callback ?? '', DEPLOY_HOOK_WORKSPACE_ID: '1' },
        undefined,
        async () => {
          if (reply.fails === 'Timeout') throw new DOMException('late', 'TimeoutError');
          if (reply.fails) throw new TypeError('fetch failed');
          return reply;
        },
      );
      try {
        await runDeployment(deps, {
          project: { id: 3, name: asked.project, githubRepo: asked.github_repo ?? '' },
          environment: asked.environment ?? 'staging', branch: asked.branch ?? 'main', commitSha: asked.commit_sha ?? '',
          actor: { id: 5, ...asked.actor }, organizationId: 1, action: asked.action,
        });
      } catch (error) {
        if (!(error instanceof DeploymentNotConfiguredError)) throw error;
        return { refused: error.message, sent, deployment: store.row ?? null };
      }
      const shown = sent.map(({ url, body, headers }) => ({ url, body, headers, timeout: timeouts.mock.calls[0][0] / 1000 }));
      return { refused: null, sent: shown, deployment: describeRow(store.row) };
    },
    callback_url_for: (base: string, id: number) => callbackUrlFor({ DEPLOY_CALLBACK_BASE_URL: base }, id),
  });
});

describe('reports that come again, late or together', () => {
  const success = '{"status":"success","logs":"released","deployment_id":41}';

  it.each(['success', 'failed', 'rolled_back', 'cancelled'])('a deployment that ended as %s never changes', async (status) => {
    const { deps, store, deployment } = setup(env, { ...running, status, finishedAt: NOW });
    const before = { ...store.row };
    for (const next of ['in_progress', 'success', 'failed', 'rolled_back', 'cancelled']) {
      expect(await report(deps, JSON.stringify({ status: next, commit_sha: 'f'.repeat(40), logs: 'late', deployment_id: 41 }))).toEqual({
        status: 409, body: { detail: 'Deployment already reached a final status.' },
      });
    }
    expect(store.row).toEqual(before);
    expect(deployment.update).not.toHaveBeenCalled();
  });

  it('counts a deployment that worked for the agent that asked for it, once', async () => {
    const byAgent = { ...running, environment: 'staging', branch: 'main', projectId: 3, organizationId: 1, triggeredById: 10 };
    const { deps, contributions } = setup(env, byAgent);
    await report(deps, '{"status":"in_progress","deployment_id":41}');
    expect(contributions).toEqual([]);
    await Promise.all([report(deps, success), report(deps, success)]);
    expect(contributions).toEqual([{
      organizationId: 1, projectId: 3, taskId: null, agentId: 10, kind: 'deployment', sourceKey: 'deploy:41',
      title: 'Deployed main to staging', url: '', occurredAt: NOW,
    }]);
    for (const [row, body] of [[byAgent, success.replace('success', 'failed')], [{ ...byAgent, triggeredById: 5 }, success]] as const) {
      const other = setup(env, row);
      await report(other.deps, body);
      expect(other.contributions).toEqual([]);
    }
  });

  it('two opposite reports at the same moment: the first one counts', async () => {
    const { deps, store } = setup(env, running);
    const answers = await Promise.all([report(deps, success), report(deps, '{"status":"failed","deployment_id":41}'), report(deps, success)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 409, 409]);
    expect(store.row).toMatchObject({ status: 'success', logs: expect.not.stringContaining("'failed'") });
  });

  it.each(['{"status":"in_progress","logs":"building","deployment_id":41}', '{"status":"in_progress","deployment_id":"41"}'])('%s ten times is logged once', async (body) => {
    const { deps, store, deployment } = setup(env, running);
    for (let i = 0; i < 10; i += 1) expect(await report(deps, body)).toEqual({ status: 200, body: { id: 41, status: 'in_progress' } });
    expect(deployment.update).toHaveBeenCalledTimes(1);
    expect(store.row.logs.match(/Provider reported/g)).toHaveLength(1);
  });

  it('keeps every different report, and a commit that comes later', async () => {
    const { deps, store } = setup(env, running);
    for (const news of [{ logs: 'step one' }, { logs: 'one' }, { logs: 'step one' }, { logs: 'one', commit_sha: 'abc1234' }]) {
      await report(deps, JSON.stringify({ status: 'in_progress', deployment_id: 41, ...news }));
    }
    expect(store.row.logs.match(/Provider reported/g)).toHaveLength(3);
    expect(store.row.commitSha).toBe('abc1234');
  });

  it('refuses a report that names another deployment, or none', async () => {
    const { deps, store } = setup(env, running);
    for (const body of ['{"status":"success"}', '{"status":"success","deployment_id":null}', '{"status":"success","deployment_id":""}']) {
      expect(await report(deps, body)).toEqual({ status: 409, body: { detail: 'The report must name its deployment: deployment_id is missing.' } });
    }
    expect((await report(deps, '{"status":"success","deployment_id":40}')).status).toBe(409);
    expect(store.row.status).toBe('in_progress');
    expect((await report(deps, '{"status":"success","deployment_id":41}')).status).toBe(200);
  });

  it.each([42, 2 ** 40])('deployment %d does not exist', async (id) => {
    expect((await report(setup(env, running).deps, success, undefined, id)).status).toBe(404);
  });

  it('drops the character the database refuses', async () => {
    const { deps, store } = setup(env, running);
    await report(deps, JSON.stringify({ status: 'success', logs: 'a\0b', deployment_id: 41 }));
    expect(store.row.logs).toContain('ab\n');
  });

  it('a wrong signature says nothing about the body or the deployment', async () => {
    const { deps, deployment } = setup(env, running);
    for (const body of [success, 'hello', '{"status":"exploded"}']) {
      for (const signature of ['', 'sha256=bad', sign(`${body} `), sign(body, 'other')]) {
        expect(await report(deps, body, signature, 99)).toEqual({ status: 401, body: { detail: 'Invalid signature.' } });
      }
    }
    expect(deployment.findUnique).not.toHaveBeenCalled();
  });
});

describe('a provider that reports before its hook has answered', () => {
  it.each([
    ['accepts', async () => ({ status: 202 }), 'success', 'success'],
    ['breaks', async () => { throw new TypeError('fetch failed'); }, 'success', 'success'],
    ['breaks', async () => { throw new TypeError('fetch failed'); }, 'in_progress', 'in_progress'],
  ])('%s: its report stays (%#)', async (_, answer, reported, expected) => {
    const context = setup(env, undefined, async () => {
      expect((await report(context.deps, JSON.stringify({ status: reported, deployment_id: 41 }))).status).toBe(200);
      return answer();
    });
    const { deployment, accepted } = await runDeployment(context.deps, request);
    expect(accepted).toBe(true);
    expect(deployment.status).toBe(expected);
    expect(context.store.row.status).toBe(expected);
  });
});

describe('the hook', () => {
  it('does not follow a redirect with a signed request', async () => {
    const { deps, sent } = setup(env, undefined, async () => ({ status: 302 }));
    expect((await runDeployment(deps, request)).accepted).toBe(false);
    expect(sent).toMatchObject([{ redirect: 'manual' }]);
  });

  it.each([undefined, '', '0', 'one', '1.5', '2', '1 2'])('is refused when it belongs to workspace %j, not to the one that asks', async (owner) => {
    const { deps, sent, deployment } = setup({ ...env, DEPLOY_HOOK_WORKSPACE_ID: owner as string });
    await expect(runDeployment(deps, request)).rejects.toThrow(DeploymentNotConfiguredError);
    expect(sent).toEqual([]);
    expect(deployment.create).not.toHaveBeenCalled();
  });

  it('is refused for a request without a workspace', async () => {
    await expect(runDeployment(setup(env).deps, { ...request, organizationId: null })).rejects.toThrow('this workspace');
  });

  it('names the workspace in the signed body', async () => {
    const { deps, sent } = setup(env);
    await runDeployment(deps, request);
    // The exact text: the approved difference of the function data covers this one key and nothing else.
    expect(sent[0].body).toBe(
      '{"action":"deploy","branch":"main","callback_url":"","commit_sha":"","deployment_id":41,"environment":"staging",' +
        '"github_repo":"o/shop","organization_id":1,"project":"Shop","project_id":3}',
    );
    expect(sent[0].headers['X-TeamFlow-Signature']).toBe(sign(sent[0].body));
  });

  it('is refused online without a secret, before anything is recorded', async () => {
    const { deps, sent, deployment } = setup({ ...env, DEPLOY_HOOK_SECRET: ' ', NODE_ENV: 'production' });
    await expect(runDeployment(deps, request)).rejects.toThrow('DEPLOY_HOOK_SECRET');
    expect(sent).toEqual([]);
    expect(deployment.create).not.toHaveBeenCalled();
  });
});
