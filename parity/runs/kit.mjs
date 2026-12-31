// What a scenario can do. Everything goes through the public API, so it works on both stacks.
import { notAvailable } from '../lib/client.mjs';
import { sleep } from '../lib/shell.mjs';

export class NotAvailable extends Error {}

const ENDED = ['completed', 'failed', 'awaiting_approval'];

export class Kit {
  constructor({ client, fakes }) {
    this.client = client;
    this.fakes = fakes;
    this.answers = [];
    this.tickets = [];
  }

  async call(method, path, body, { via } = {}) {
    const answer = await this.client.send({ method, path, body, via, as: 'owner' });
    if (notAvailable(answer)) throw new NotAvailable(`${method} ${path.replace(/\d+/g, '<id>')}`);
    return answer;
  }

  /** A call that must work for the scenario to make sense. */
  async must(method, path, body, more) {
    const answer = await this.call(method, path, body, more);
    if (answer.status >= 300) throw new Error(`${method} ${path}: ${answer.status} ${JSON.stringify(answer.body).slice(0, 500)}`);
    return answer.body;
  }

  /** A call whose answer is part of the result. */
  async note(name, method, path, body, more) {
    const answer = await this.call(method, path, body, more);
    const { detail, message, error } = answer.body ?? {};
    this.answers.push({ name, status: answer.status, says: detail ?? message ?? error ?? null });
    return answer;
  }

  connectGitHub() {
    return this.must('POST', '/api/integrations/github/connect/', { github_token: 'parity-token', default_visibility: 'private' });
  }

  /** A project without a repository. */
  async project(name, github_repo = '') {
    const { id } = await this.must('POST', '/api/projects', { name, description: 'Invented for the comparison', github_repo });
    this.projectId = id;
  }

  /** The usual way: TeamFlow creates the repository. `files` are then added by someone else. */
  async projectWithRepo(name, files) {
    await this.project(name);
    this.setupTicket = await this.ticket({ title: 'Only for the setup' });
    await this.must('POST', this.createRepoPath(), { private: true });
    await this.repoCreated();
    if (files) this.commit('main', 'Add the shop', files);
  }

  createRepoPath() {
    return `/api/projects/${this.projectId}/devops_create_repo/`;
  }

  /** Creating it ends with an event on the project's first ticket, so there must be one. */
  async repoCreated() {
    const [ticket] = this.tickets;
    await this.until('the "repository created" event', async () =>
      (await this.must('GET', `/api/agents/events/?task=${ticket}`)).events.some((event) => event.event_type === 'completed'));
    this.repo = (await this.must('GET', `/api/projects/${this.projectId}`)).github_repo;
  }

  /** A repository that existed before TeamFlow. */
  async projectWithOldRepo(name, files) {
    this.repo = `parity-owner/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    this.fakes.store.create(this.repo, { files });
    await this.project(name, this.repo);
  }

  /** Someone else pushes to the repository. */
  commit(branch, message, files) {
    const { store } = this.fakes;
    const repo = store.get(this.repo);
    const old = store.resolve(repo, branch);
    const tree = store.writeTree(repo, old, Object.entries(files).map(([path, content]) => ({ path, content })));
    store.git(repo.dir, ['update-ref', `refs/heads/${branch}`, store.writeCommit(repo, { message, tree, parents: [old] })]);
  }

  async ticket(fields) {
    const { id } = await this.must('POST', '/api/tasks', { project: this.projectId, ...fields });
    this.tickets.push(id);
    return id;
  }

  agent(fields) {
    return this.must('POST', '/api/agents/custom/', fields);
  }

  async until(what, check, seconds = 90) {
    for (let i = 0; i < seconds * 2; i += 1) {
      const value = await check();
      if (value) return value;
      await sleep(500);
    }
    throw new Error(`Waited ${seconds} seconds for ${what}.`);
  }

  /** Waits until every run of the ticket has ended. */
  finished(ticket, runs = 1) {
    return this.until(`the run of ticket ${ticket}`, async () => {
      const traces = await this.must('GET', `/api/agents/traces/${ticket}/`);
      return traces.length >= runs && traces.every(({ status }) => ENDED.includes(status));
    });
  }

  /** Starts a run and waits for its end. A refused start is part of the result. */
  async run(ticket, path = `/api/agents/dispatch/${ticket}/`, body = {}) {
    const answer = await this.note('start', 'POST', path, body);
    if (answer.status < 300) await this.finished(ticket);
  }

  async decide(ticket, action, body = {}) {
    const [approval] = await this.must('GET', `/api/agents/approvals/?task=${ticket}`);
    if (!approval) throw new Error('There is no approval to decide.');
    const { status } = await this.note(action, 'POST', `/api/agents/approvals/${approval.id}/${action}/`, body);
    if (action !== 'approve' || status >= 300) return;
    await this.until('the release', async () =>
      !['pending', 'approved'].includes((await this.must('GET', `/api/agents/approvals/${approval.id}/`)).status));
    await this.finished(ticket);
  }

  /** Until step 14 moves releases, the new version has no list of approvals, and nothing that could add one. */
  async approvals(ticket) {
    try {
      return await this.must('GET', `/api/agents/approvals/?task=${ticket}`);
    } catch (error) {
      if (error instanceof NotAvailable) return [];
      throw error;
    }
  }

  /** What the scenario left behind: the thing that is compared. */
  async result() {
    const tickets = [];
    const known = this.projectId ? await this.must('GET', `/api/tasks?project=${this.projectId}`) : [];
    for (const id of known.map((task) => task.id).filter((id) => id !== this.setupTicket).sort((a, b) => a - b)) {
      const events = await this.must('GET', `/api/agents/events/?task=${id}&limit=200`);
      tickets.push({
        ticket: await this.must('GET', `/api/tasks/${id}`),
        comments: await this.must('GET', `/api/comments?task=${id}`),
        events: events.events,
        runs: await this.must('GET', `/api/agents/traces/${id}/`),
        approvals: await this.approvals(id),
      });
    }
    return {
      answers: this.answers,
      tickets,
      github: this.repo ? this.fakes.store.snapshot(this.repo) : null,
      received: this.fakes.takeReceived(),
    };
  }
}
