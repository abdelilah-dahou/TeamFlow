import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportAgents, importAgents } from './move-agents.js';
import { signIn, type ApiAgent } from './teamflow-api.js';

/** Invented agents only. */
const AGENTS = [
  { name: 'Release Writer', title: 'Writes notes', instructions: 'Three bullet points.', can_write_code: false, is_active: true },
  { name: 'Code Helper', title: 'Fixes small bugs', instructions: 'Keep changes small.', can_write_code: true, is_active: false },
];

describe('moving agents', () => {
  let folder: string;
  let file: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'teamflow-agents-'));
    file = join(folder, 'agents.json');
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  /** A TeamFlow that keeps agents in memory and answers like the API. */
  function teamflow(agents: ApiAgent[] = []) {
    const calls: string[] = [];
    const api: any = {
      get: async () => structuredClone(agents),
      post: async (_path: string, body: any) => {
        calls.push(`create ${body.name}`);
        const agent = { id: agents.length + 1, is_active: true, can_write_code: false, ...body };
        agents.push(agent);
        return agent;
      },
      patch: async (path: string, body: any) => {
        const agent = agents.find(({ id }) => path === `/agents/custom/${id}/`)!;
        calls.push(`change ${agent.name}: ${Object.keys(body)}`);
        return Object.assign(agent, body);
      },
    };
    return { api, agents, calls };
  }
  function keyboard(...answers: string[]) {
    const screen: string[] = [];
    const next = async (question: string) => {
      screen.push(question);
      return answers.shift() ?? '';
    };
    return { say: (text: string) => void screen.push(text), ask: next, askHidden: next, screen };
  }
  const withIds = () => AGENTS.map((agent, index) => ({ id: index + 40, agent_key: 'custom-x', user: 5, ...agent }));
  const save = (agents: unknown) => writeFileSync(file, JSON.stringify({ agents }));

  it('carries agents over with nothing that belongs to the old installation, and changes nothing the second time', async () => {
    await exportAgents(teamflow(withIds()).api, keyboard(), file);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ agents: AGENTS });

    const target = teamflow();
    await importAgents(target.api, keyboard('yes', 'yes'), file);
    expect(target.agents).toMatchObject(AGENTS);
    target.calls.length = 0;
    const second = keyboard();
    await importAgents(target.api, second, file);
    expect(target.calls).toEqual([]);
    expect(second.screen.at(-1)).toContain('Nothing was changed');
  });

  it('updates by name and sends only what is different', async () => {
    save([{ ...AGENTS[0], name: 'release writer', title: 'Writes better notes' }]);
    const target = teamflow(withIds());
    await importAgents(target.api, keyboard('yes'), file);
    expect(target.calls).toEqual(['change Release Writer: title']);
  });

  it('gives the right to write code only after a second yes', async () => {
    save(AGENTS);
    const target = teamflow();
    await importAgents(target.api, keyboard('yes', 'no'), file);
    expect(target.agents.map((agent) => agent.can_write_code)).toEqual([false, false]);
  });

  it('shows a preview without the instructions, and does nothing without a yes', async () => {
    save(AGENTS);
    const target = teamflow();
    const { screen, ...rest } = keyboard('no');
    await expect(importAgents(target.api, rest, file)).rejects.toThrow('Nothing was changed.');
    expect(target.calls).toEqual([]);
    expect(screen[0]).toContain('Code Helper (Fixes small bugs): new; writes code; off');
    expect(screen.join()).not.toContain('Keep changes small');
  });

  it.each([
    ['a password in the instructions', [{ ...AGENTS[0], instructions: 'Use password: Winter2026x' }], 'password or key'],
    ['the same name twice', [AGENTS[0], { ...AGENTS[0], name: 'RELEASE writer' }], 'twice'],
    ['a missing title', [{ ...AGENTS[0], title: '' }], 'agent 1, title'],
    ['no agents', [], 'agents'],
  ])('refuses a file with %s before anything is sent', async (_what, agents, reason) => {
    save(agents);
    const target = teamflow();
    await expect(importAgents(target.api, keyboard('yes', 'yes'), file)).rejects.toThrow(reason);
    expect(target.calls).toEqual([]);
  });

  it('never writes into a Git folder or over a file', async () => {
    const { api } = teamflow(withIds());
    await expect(exportAgents(api, keyboard(), 'agents.json')).rejects.toThrow('Git');
    save(AGENTS);
    await expect(exportAgents(api, keyboard(), file)).rejects.toThrow('already exists');
  });

  it('signs in only over https or to this computer, and tells why the API refused', async () => {
    await expect(signIn(keyboard(), 'http://teamflow.example.test')).rejects.toThrow('https');
    const send: any = vi.fn(async () => Response.json({ message: 'Invalid email or password' }, { status: 401 }));
    await expect(signIn(keyboard('a@example.test', 'ci-secret-x'), 'http://localhost:3100', send)).rejects.toThrow(
      'TeamFlow answered 401. Invalid email or password',
    );
    expect(send.mock.calls[0][0]).toBe('http://localhost:3100/api/auth/login/');
  });
});
