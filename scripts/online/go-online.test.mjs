// The command that does everything, against an invented Vercel, Supabase and owner.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { APP_PASSWORD, DONE, git, go, goForReal, made, online, OWNER_PASSWORD, plantFile, plantInVercel, programs, repo, servers, settings, start, state, stateFile, supabase, testThatNothingLeaked, write } from './stand-ins/going-online.mjs';

test('the whole way: makes both projects, sends every setting, and runs the parts in order', async () => {
  const { code, output } = await go([], { STRIPE_SECRET_KEY: 'left-in-the-terminal', VERCEL_TOKEN: 'left-in-the-terminal' });
  assert.equal(code, 0, output);
  assert.deepEqual([...output.matchAll(/^(\w+): passed$/gm)].map(([, name]) => name), DONE);
  assert.deepEqual(programs().map(({ name }) => name), ['setup-check-config', 'migrate', 'access', 'deploy-api', 'deploy-web', 'outside']);
  for (const { name, has } of programs()) {
    assert.deepEqual([has.STRIPE_SECRET_KEY, has.VERCEL_TOKEN].filter((_, index) => index || !name.startsWith('deploy')).join(''), '', name);
    assert.equal(has.DIRECT_URL, ['migrate', 'access'].includes(name), `${name} and the strongest password`);
  }
  assert.match(output, /^Done: .* The web address is https:\/\/teamflow-invented\.vercel\.app$/m);
  const [api, web] = state().projects;
  assert.deepEqual([api.rootDirectory, web.rootDirectory, api.nodeVersion, web.framework], ['backend-nest', 'frontend', '22.x', 'nextjs']);
  assert.deepEqual([api.ssoProtection, api.resourceConfig], [{ deploymentType: 'all_except_custom_domains' }, { functionDefaultRegions: ['cdg1'] }]);
  for (const { key, type, target } of [...api.envs, ...web.envs]) {
    assert.deepEqual(target, ['production'], key);
    assert.equal(type, /SECRET|KEY|DATABASE_URL/.test(key) && !key.endsWith('PUBLISHABLE_KEY') ? 'sensitive' : 'plain', key);
  }
  assert.ok(!api.envs.some(({ key }) => key === 'DIRECT_URL'));
  assert.ok(!api.envs.some(({ key }) => key.startsWith('BOT_RELAY')), 'the relay is off until relay-on');
  assert.equal(web.envs.find(({ key }) => key === 'NEXT_PUBLIC_AGENT_RUNS_ENABLED').value, 'false');
  const { DATABASE_URL, CORS_ALLOWED_ORIGINS, AGENT_RUNS_ENABLED } = settings('api.env');
  assert.equal(decodeURIComponent(new URL(DATABASE_URL).password), APP_PASSWORD);
  assert.deepEqual([CORS_ALLOWED_ORIGINS, AGENT_RUNS_ENABLED], ['https://teamflow-invented.vercel.app', 'false']);
  assert.equal(decodeURIComponent(new URL(settings('owner.env').DIRECT_URL).password), OWNER_PASSWORD);
});

test('a private try-out goes on with open switches and warns, but stops when data can be read', async () => {
  Object.assign(supabase, { dataApi: 'closed', encryptedOnly: false });
  assert.match((await goForReal()).output, /STOPPED: The Supabase switch/);
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.equal([...output.matchAll(/WARNING, .*Before real users come: http/g)].length, 2);
  assert.match((await start('go-online.mjs', ['--plan', '--private-try-out'])).output, /later {2}Enable Data API: off/);
  supabase.dataApi = 'open';
  const stopped = await go();
  assert.equal(stopped.code, 1);
  assert.match(stopped.output, /accounts_user can be READ by anyone/);
});

test('the Data API that reads nothing at all: right once the API online shows that the database is well', async () => {
  supabase.dataApi = 'reads';
  const first = await go(['owner']);
  assert.match(first.output, /STOPPED: Supabase did not answer as expected.*no API of TeamFlow is online yet/);
  const api = { address: `http://127.0.0.1:${servers.http.address().port}` };
  write(join(online, 'made.json'), JSON.stringify({ projects: { api }, passed: {}, agentRuns: false }));
  const { code, output } = await go(['owner']);
  assert.equal(code, 0, output);
  assert.match(output, /Enable Data API: off: right; it answered 503 \(PGRST002\) 6 times/);
});

test('a second run keeps the projects and the secrets', async () => {
  await go();
  const first = [readFileSync(join(online, 'random.env'), 'utf8'), readFileSync(join(online, 'api.env'), 'utf8')];
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.match(output, /teamflow-api: exists, address/);
  assert.equal(state().projects.length, 2);
  assert.deepEqual([readFileSync(join(online, 'random.env'), 'utf8'), readFileSync(join(online, 'api.env'), 'utf8')], first);
});

test('the plan and a start without the approval make nothing', async () => {
  rmSync(join(online, 'gemini.env'));
  const plan = await start('go-online.mjs', ['--plan']);
  assert.equal(plan.code, 0, plan.output);
  for (const wanted of [/Project teamflow-api: would be made/, /DATABASE_URL: secret, Production only/, /1_first/, /GEMINI_API_KEY: not sent and not needed/, /BOT_RELAY_SECRET: not sent/, /Bot relay: off/, /setting CLERK_SECRET_KEY: secret, NOT sent/, /PASSWORD_SIGN_IN=off/, /TO DO {2}The publishable key of Clerk.*\n.*--private-try-out/, /TO DO {2}The secret key of Clerk.*\n.*https:\/\/vercel\.com\/asta-builds-projects\/teamflow-api\//]) assert.match(plan.output, wanted);
  for (const args of [[], ['api'], ['--yes'], ['--plan', '--yes-go-online'], ['--yes-go-online', 'everything'], ['--yes-go-online', '--key-later'], ['--yes-go-online', 'api', '--private-try-out'], ['--yes-go-online', 'relay-on', 'api']]) {
    const { code, output } = await start('go-online.mjs', args);
    assert.equal(code, 1);
    assert.match(output, /Nothing was done/);
  }
  assert.doesNotMatch(plan.output, /The Gemini key/);
  assert.match((await start('go-online.mjs', ['--plan', '--private-try-out'])).output, /done {3}The publishable key of Clerk/);
  assert.deepEqual(readdirSync(online).sort(), ['clerk.env', 'public.env']);
  assert.ok(state().calls.every(({ method }) => method === 'GET'));
  assert.deepEqual(programs(), []);
});

test('after a failure the later parts refuse to run alone', async () => {
  write(plantFile, '{"fails":"access"}');
  await go();
  for (const name of ['api', 'web', 'outside']) assert.match((await go([name])).output, /has to pass first/);
  write(plantFile, '{}');
  const { code, output } = await go(['access', 'api', 'web', 'outside']);
  assert.equal(code, 0, output);
});

test('a new version has to pass every check again, and only committed files go online', async () => {
  await go();
  write(join(repo, 'backend-nest/package.json'), '{"type":"module"} ');
  assert.match((await go(['api'])).output, /not committed/);
  git('commit', '-qam', 'second');
  assert.match((await go(['api'])).output, /"access" has to pass first/);
});

test('refuses settings that point to another database', async () => {
  await go();
  const file = join(online, 'owner.env');
  for (const [from, to] of [['mghwveazjsjnomyycdlg', 'anotherprojectanother'], ['@127.0.0.1', '@db.example.invalid']]) {
    const good = readFileSync(file, 'utf8');
    write(file, good.replace(from, to));
    const { code, output } = await go(['migrate']);
    assert.equal(code, 1);
    assert.match(output, /DIRECT_URL does not point to the Supabase project/);
    write(file, good);
    await go(['check']);
  }
  assert.equal(programs().filter(({ name }) => name === 'migrate').length, 1);
});

test('goes on with its own project when the line was cut, and asks for an address when none came', async () => {
  plantInVercel({ breakAfterCreate: true, noAddress: true });
  assert.equal((await go()).code, 1);
  plantInVercel({ noAddress: true });
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.equal(state().projects.length, 2);
  assert.match(output, /https:\/\/teamflow-api-[0-9a-f]{6}\.vercel\.app/);
});

test('refuses a project connected to Git, a forbidden setting and one that previews can use', async () => {
  await go();
  const good = state();
  const withEnv = (env) => ({ ...good, projects: good.projects.map((project, index) => (index ? project : { ...project, envs: [...project.envs.filter(({ key }) => key !== env.key), env] })) });
  write(stateFile, JSON.stringify({ ...good, projects: good.projects.map((project) => ({ ...project, link: { type: 'github' } })) }));
  assert.match((await go(['projects'])).output, /connected to a Git repository/);
  write(stateFile, JSON.stringify(good));
  await go(['projects']);
  write(stateFile, JSON.stringify(withEnv({ key: 'DIRECT_URL', type: 'sensitive', target: ['production'] })));
  assert.match((await go(['settings'])).output, /DIRECT_URL is set on Vercel and must never be there/);
  write(stateFile, JSON.stringify(withEnv({ key: 'JWT_SECRET', type: 'sensitive', target: ['production', 'preview'] })));
  assert.match((await go(['settings'])).output, /JWT_SECRET on Vercel is not for Production only/);
});

test('agents-on and agents-off; a switch turned off on Vercel is not turned on again by itself', async () => {
  await go();
  const value = () => state().projects[0].envs.find(({ key }) => key === 'AGENT_RUNS_ENABLED').value;
  const limits = join(repo, 'backend-nest/src/limits.ts');
  write(limits, 'AGENT_MAX_RUNS_PER_DAY');
  git('commit', '-qam', 'without a limit');
  assert.match((await go(['agents-on'])).output, /Agents cannot be on with this version: it does not read AI_ACCESS_MODE, so strangers/);
  assert.equal(value(), 'false');
  write(limits, 'AI_ACCESS_MODE AGENT_MAX_RUNS_PER_DAY');
  git('commit', '-qam', 'with both limits');
  assert.equal((await go(['agents-on'])).code, 0);
  assert.equal(value(), 'true');
  assert.equal(state().projects[1].envs.find(({ key }) => key === 'NEXT_PUBLIC_AGENT_RUNS_ENABLED').value, 'true');
  const changed = state();
  changed.projects[0].envs.find(({ key }) => key === 'AGENT_RUNS_ENABLED').value = 'false';
  write(stateFile, JSON.stringify(changed));
  assert.match((await go()).output, /Somebody switched the agents off/);
  assert.equal((await go(['agents-off'])).code, 0);
  assert.equal(value(), 'false');
});

testThatNothingLeaked();
