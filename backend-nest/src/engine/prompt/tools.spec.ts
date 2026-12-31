import { BRANCH, depsFor, github, newRepository } from '../../../test/fake-github.js';
import { runTools, type ToolRequest } from './tools.js';

const ask = (role: string, prompt: string, githubRepo = 'o/r'): ToolRequest => ({
  ticket: { id: 7, title: 'Totals', projectId: 1 }, githubRepo, role, prompt, contextCount: 1,
});

it('names the same tools as before for each seat, and reads GitHub only where it says so', async () => {
  const names = async (role: string) => (await runTools(depsFor('o/r'), ask(role, 'Look at this'))).map(({ name }) => name);
  expect(await names('pm')).toEqual(['wbs_decomposition_and_risk_matrix']);
  expect(await names('tech_lead')).toEqual(['pgvector_rag_query']);
  expect(await names('backend')).toEqual(['pgvector_rag_query', 'repository_status']);
  for (const role of ['frontend', 'devops', 'designer', 'seo']) expect(await names(role)).toEqual([]);
  expect(github.calls).toEqual([]);
});

it('does what a person orders, on real files, and changes nothing', async () => {
  const { raw, push } = await newRepository({ 'a.json': '{}', 'b.ts': 'f()', 'c.py': 'x' });
  const order = 'Git pull, run the build and push the branch';
  const [pull, build, pushed] = await runTools(depsFor(raw.name), ask('backend', order));
  expect(pull).toEqual({ name: 'git_pull', output: expect.stringMatching(/^Latest commit on main: [0-9a-f]{7} \S/) });
  expect(build).toEqual({ name: 'run_project_build', output: 'On main: Static checks PASSED (2 files checked, 0 errors).' });
  expect(pushed).toEqual({ name: 'git_push', output: 'Nothing to push: this ticket has no branch yet.' });

  github.fakes.store.git(raw.dir, ['update-ref', `refs/heads/${BRANCH}`, 'refs/heads/main']);
  push(BRANCH, [{ path: 'b.ts', content: 'f(' }]);
  const [check] = await runTools(depsFor(raw.name), ask('qa', 'Look'));
  expect(check.name).toBe('run_static_checks');
  expect(check.output).toMatch(new RegExp(`^On ${BRANCH}: Static checks FAILED .*b\\.ts`, 's'));
  const outputs = async (role: string) => (await runTools(depsFor(raw.name), ask(role, 'Git push'))).map(({ output }) => output);
  expect((await outputs('frontend'))[0]).toContain(`${BRANCH} is on GitHub already`);
  expect((await outputs('qa'))[0]).toBe('Not pushed: the qa seat does not push branches.');
  expect(github.calls.filter((call) => !call.startsWith('GET'))).toEqual([]);
});

it('does nothing for a question', async () => {
  expect(await runTools(depsFor('o/r'), ask('frontend', 'Should I git push?'))).toEqual([]);
});

it('stops at 40 files and says so', async () => {
  const files = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`f${i}.json`, '{}']));
  const { raw } = await newRepository(files);
  const [check] = await runTools(depsFor(raw.name), ask('qa', 'Look'));
  expect(check.output).toBe('On main: Static checks PASSED (40 files checked, 0 errors). Only 40 of 45 files were checked.');
});

it('reports a problem with GitHub instead of stopping', async () => {
  const [check] = await runTools(depsFor(''), ask('qa', 'Look', ''));
  expect(check.output).toContain('Not done: Connect or create a GitHub repository');
  github.before = () => ({ status: 502 });
  const [again] = await runTools(depsFor('o/r'), ask('qa', 'Look'));
  expect(again.output).toBe('Not done: GitHub returned HTTP 502');
});
