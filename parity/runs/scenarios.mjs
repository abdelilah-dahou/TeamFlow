// The full runs. `write` is the invented model and is only used by --record;
// afterwards its answers come from saved-answers.json. `step` is the step of the plan that must make it work.
const PYTHON = { 'requirements.txt': 'pytest\n', 'app/__init__.py': '' };
const NODE = { 'package.json': '{ "name": "shop", "private": true, "scripts": { "build": "node -e 0", "test": "node -e 0" } }\n' };

const file = (path, code) => `FILE: ${path}\nCODE:\n${code}\n---\n`;
const total = (body) => file('app/totals.py', `"""Totals — prix en €."""\n\n\ndef total(items):\n    ${body}`);
const PAGE = file('src/app/total/page.tsx', "```tsx\nexport default function Page() {\n  return <main className=\"p-4\">Total : 3 €</main>;\n}\n```");
const isFrontend = (system) => /frontend/i.test(system.split('.')[0]);
const bothSides = (backend) => ({ system }) => (isFrontend(system) ? PAGE : backend);

const API = { title: 'Add an API for totals', description: 'Add up the prices. “Déjà vu” 🚀', task_type: 'feature', priority: 'high' };

/** A project with a repository, one ticket, and a run of the graph. */
const graph = (name, files, ticket, then = () => {}) => async (kit) => {
  await kit.projectWithRepo(name, files);
  const id = await kit.ticket(ticket);
  await kit.run(id);
  await then(kit, id);
};
const chain = (name, then = () => {}) => async (kit) => {
  await kit.projectWithRepo(name, PYTHON);
  const id = await kit.ticket(API);
  await kit.run(id, `/api/agents/swarm-chain/${id}/`, { instruction: 'Keep it small' });
  await then(kit, id);
};

export const scenarios = [
  {
    name: 'graph: passes, is approved and merged', step: '14',
    write: () => `Here it is.\n\n${total('return sum(items)')}${file('tests/test_totals.py', 'from app.totals import total\n\n\ndef test_total():\n    assert total([1, 2]) == 3')}`,
    act: graph('Graph pass', PYTHON, API, (kit, id) => kit.decide(id, 'approve', { reason: 'Looks good' })),
  },
  {
    name: 'graph: sent back once, then passes', step: '14',
    write: ({ call }) => total(call ? 'return sum(items)' : 'return 0  # PARITY_FAIL_BUILD'),
    act: graph('Graph twice', PYTHON, API),
  },
  {
    name: 'graph: sent back until it stops', step: '14',
    write: ({ call }) => total(`return ${call}  # PARITY_FAIL_BUILD`),
    act: graph('Graph stop', PYTHON, API),
  },
  {
    name: 'graph: code that does not parse', step: '14',
    write: () => total('return sum(items'),
    act: graph('Graph syntax', PYTHON, API),
  },
  {
    name: 'graph: files outside the project, and a secret', step: '14',
    write: () => `${total('return sum(items)')}${file('../outside.py', 'x = 1')}${file('.env', 'TOKEN=1')}`,
    act: graph('Graph paths', PYTHON, API),
  },
  {
    name: 'graph: a page', step: '14',
    write: () => PAGE,
    act: graph('Graph page', NODE, { title: 'Show the total on a board', description: 'A small page' }),
  },
  {
    name: 'graph: search engines', step: '14',
    write: () => PAGE,
    act: graph('Graph search', NODE, { title: 'SEO of the home page', description: 'Better titles' }),
  },
  {
    name: 'graph: nothing to build', step: '14',
    write: () => file('notes.md', 'Only text.'),
    act: graph('Graph text', null, { title: 'Write notes', description: '' }),
  },
  {
    name: 'graph: the model gives no answer', step: '14',
    write: () => null,
    act: graph('Graph silent', PYTHON, API),
  },
  {
    name: 'graph: a project without a repository', step: '14',
    write: () => total('return sum(items)'),
    async act(kit) {
      await kit.project('Graph alone');
      await kit.run(await kit.ticket(API));
    },
  },
  {
    name: 'graph: a repository that existed before', step: '14',
    write: () => total('return sum(items)'),
    async act(kit) {
      await kit.projectWithOldRepo('Graph old repo', PYTHON);
      await kit.run(await kit.ticket(API));
    },
  },
  {
    name: 'graph: the branch moves before the approval', step: '14',
    write: () => total('return sum(items)'),
    act: graph('Graph moved', PYTHON, API, async (kit, id) => {
      kit.commit(kit.fakes.store.get(kit.repo).pulls[0].head, 'Late change', { 'late.txt': 'too late\n' });
      await kit.decide(id, 'approve');
    }),
  },
  {
    name: 'chain: passes, and the release is refused', step: '14',
    write: bothSides(total('return sum(items)')),
    act: chain('Chain pass', (kit, id) => kit.decide(id, 'reject', { reason: 'Not this week' })),
  },
  {
    name: 'chain: does not pass', step: '14',
    write: bothSides(total('return 0  # PARITY_FAIL_BUILD')),
    act: chain('Chain fail'),
  },
  {
    name: 'comment: an agent is asked for code', step: '12',
    write: () => `I added it.\n\n${total('return sum(items)')}`,
    async act(kit) {
      await kit.projectWithRepo('Comment code', PYTHON);
      const id = await kit.ticket(API);
      await kit.note('comment', 'POST', '/api/comments/', { task: id, body: '@pm please add the total' }, { via: 'django' });
      await kit.finished(id);
    },
  },
  {
    name: 'comment: a question for two agents', step: '12',
    write: ({ call }) => `Answer ${call + 1}: use a list. @qa should not start from this.`,
    async act(kit) {
      await kit.projectWithRepo('Comment question', PYTHON);
      const id = await kit.ticket(API);
      await kit.note('comment', 'POST', `/api/tasks/${id}/comments/`, { body: '@backend_core and @qa: which type should `items` have?' }, { via: 'django' });
      await kit.finished(id);
    },
  },
  {
    name: 'custom agent: text only', step: '10',
    write: () => `Voici la note.\n\n${file('app/ignored.py', 'x = 1')}`,
    async act(kit) {
      await kit.projectWithRepo('Custom text', PYTHON);
      const agent = await kit.agent({ name: 'Nora', title: 'Writer', instructions: 'Écris des notes courtes.' });
      await kit.run(await kit.ticket({ ...API, assignee: agent.user }));
    },
  },
  {
    name: 'custom agent: writes code', step: '10',
    write: () => `Done.\n\n${total('return sum(items)')}`,
    async act(kit) {
      await kit.projectWithRepo('Custom code', PYTHON);
      const agent = await kit.agent({ name: 'Carl', title: 'Coder', instructions: 'Write small functions.', can_write_code: true });
      const id = await kit.ticket({ ...API, assignee: agent.user });
      await kit.must('POST', `/api/tasks/${id}/comments`, { body: 'Prices can be negative.' });
      await kit.run(id);
    },
  },
  {
    name: 'plan: becomes tickets', step: '12',
    write: () => `\`\`\`json\n${JSON.stringify({
      pm_summary: 'Two tickets — c’est tout.',
      tickets: [
        { title: '[Backend] Totals', type: 'feature', priority: 'high', description: 'As a buyer, I want a total.', dialogue: 'A small start.' },
        { title: '[QA] Check totals', type: 'chore', priority: 'whenever', description: 'Given two prices' },
      ],
    })}\n\`\`\``,
    async act(kit) {
      await kit.project('Plan good');
      await kit.note('plan', 'POST', `/api/projects/${kit.projectId}/pm_generate_tasks/`, { plan: '# A shop\nAdd up the prices' });
    },
  },
  {
    name: 'plan: the model answers with nonsense', step: '12',
    write: () => 'Sure! I will think about it.',
    async act(kit) {
      await kit.project('Plan bad');
      await kit.note('plan', 'POST', `/api/projects/${kit.projectId}/pm_generate_tasks/`, { plan: 'Add up the prices' });
    },
  },
  {
    name: 'repository: is created', step: '12',
    write: () => null,
    async act(kit) {
      await kit.project('Fresh Shop');
      await kit.ticket({ title: 'First ticket' });
      await kit.note('create', 'POST', kit.createRepoPath(), { private: true, description: 'A shop' });
      await kit.repoCreated();
    },
  },
];
