// The keys that only the owner has, of Gemini and of Clerk: looked for, never read.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { box, CLERK_KEY, CLERK_SECRET, DONE, go, made, online, plantInVercel, programs, saveClerk, settings, start, state, stateFile, testThatNothingLeaked, write } from './stand-ins/going-online.mjs';

const KEY = 'GEMINI_API_KEY';
const keyOnVercel = () => state().projects[0].envs.find(({ key }) => key === KEY);
/** What the owner does on vercel.com, without us. */
const typeOnVercel = (env) => {
  const changed = state();
  const [api] = changed.projects;
  api.envs = [...api.envs.filter(({ key }) => key !== KEY), ...(env ? [{ key: KEY, type: 'sensitive', target: ['production'], updatedAt: 1, ...env }] : [])];
  write(stateFile, JSON.stringify(changed));
};

test('without agents nobody asks for a Gemini key, and nothing warns about one', async () => {
  rmSync(join(online, 'gemini.env'));
  const plan = await start('go-online.mjs', ['--plan', '--private-try-out']);
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.deepEqual([...output.matchAll(/^(\w+): passed$/gm)].map(([, name]) => name), DONE);
  assert.match(plan.output, /setting GEMINI_API_KEY: not sent and not needed/);
  assert.doesNotMatch(plan.output, /The Gemini key|owner-gemini-key/);
  assert.doesNotMatch(output, /gemini|WARNING/i);
  assert.equal(keyOnVercel(), undefined);
  assert.ok(!(KEY in settings('api.env')));
});

test('agents need a key; one that the owner added on Vercel is left alone by every later run', async () => {
  rmSync(join(online, 'gemini.env'));
  await go();
  for (const wrong of [null, { target: ['preview'] }]) {
    typeOnVercel(wrong);
    assert.match((await go(['agents-on'])).output, /STOPPED: The Gemini key is missing, so the agents stay off/);
    assert.equal(made().agentRuns, false);
  }
  typeOnVercel({});
  const typed = keyOnVercel();
  assert.match((await start('go-online.mjs', ['--plan'])).output, /setting GEMINI_API_KEY: on Vercel already, stays as it is/);
  for (const args of [[], ['agents-on'], []]) {
    rmSync(join(box, 'programs.json'), { force: true });
    const { code, output } = await go(args);
    assert.equal(code, 0, output);
    assert.match(output, /GEMINI_API_KEY: on Vercel already, stays as it is/);
    assert.equal(programs()[0].MODEL_KEY_ON_VERCEL, 'yes');
  }
  assert.deepEqual(keyOnVercel(), typed);
  assert.equal(settings('api.env').AGENT_RUNS_ENABLED, 'true');
  typeOnVercel(null);
  assert.match((await go(['settings'])).output, /STOPPED: The Gemini key is missing, and the agents are on.*agents-off/);
  assert.equal((await go(['agents-off'])).code, 0);
});

test('a key changed on Vercel wins over the one of this computer, and is never read', async () => {
  await go();
  const sent = keyOnVercel();
  assert.equal((await go(['settings'])).code, 0);
  assert.notEqual(keyOnVercel().updatedAt, sent.updatedAt, 'our own key is sent again');
  typeOnVercel({ type: 'encrypted', value: 'invented-readable-value' });
  const { code, output } = await go(['settings']);
  assert.equal(code, 0, output);
  assert.match(output, /stays as it is\. The one of this computer is not used/);
  assert.match(output, /WARNING, GEMINI_API_KEY: it can be read on Vercel/);
  assert.equal(keyOnVercel().value, 'invented-readable-value');
  for (const name of ['made.json', 'api.env']) assert.ok(!readFileSync(join(online, name), 'utf8').includes('invented-readable-value'));
  assert.doesNotMatch(output, /invented-readable-value/);
  typeOnVercel({ target: ['production', 'preview'] });
  assert.match((await go(['settings'])).output, /GEMINI_API_KEY on Vercel is not for Production only/);
});

test('Clerk: both projects get the public key, and the secret one on Vercel is only looked for', async () => {
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.equal(settings('api.env').CLERK_SESSION_CLAIMS, 'off');
  const visible = (index) => Object.fromEntries(state().projects[index].envs.map(({ key, value }) => [key, value]));
  const api = visible(0);
  assert.deepEqual([api.PASSWORD_SIGN_IN, api.CLERK_PUBLISHABLE_KEY, api.CLERK_AUTHORIZED_PARTIES], ['off', CLERK_KEY, 'https://teamflow-invented.vercel.app']);
  assert.equal(visible(1).NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_KEY);
  assert.ok(!('CLERK_SECRET_KEY' in visible(1)));
  assert.ok(!('CLERK_SECRET_KEY' in settings('api.env')));
  const check = programs().find(({ name }) => name === 'setup-check-config');
  assert.deepEqual([check.CLERK_KEY_ON_VERCEL, check.CLERK_SECRET_KEY, check.PASSWORD_SIGN_IN], ['yes', '', 'off']);
  assert.equal(programs().find(({ name }) => name === 'outside').CLERK_PUBLISHABLE_KEY, CLERK_KEY);

  const typed = (changes) => {
    const changed = state();
    const [project] = changed.projects;
    project.envs = [...project.envs.filter(({ key }) => key !== 'CLERK_SECRET_KEY'), ...(changes ? [{ key: 'CLERK_SECRET_KEY', type: 'sensitive', target: ['production'], updatedAt: 7, ...changes }] : [])];
    write(stateFile, JSON.stringify({ ...changed, calls: [] }));
    return project.envs.at(-1);
  };
  const own = typed({ type: 'encrypted', value: CLERK_SECRET });
  const again = await go();
  assert.equal(again.code, 0, again.output);
  assert.match(again.output, /WARNING, CLERK_SECRET_KEY: it can be read on Vercel/);
  assert.deepEqual(state().projects[0].envs.find(({ key }) => key === 'CLERK_SECRET_KEY'), own);

  // Once the project is there, a missing key stops everything before any change.
  for (const [changes, says] of [[null, /secret key of Clerk is missing on Vercel/], [{ target: ['preview'] }, /is missing on Vercel/], [{ target: ['production', 'preview'] }, /CLERK_SECRET_KEY on Vercel is not for Production only/]]) {
    typed(changes);
    const stopped = await go();
    assert.equal(stopped.code, 1);
    assert.match(stopped.output, says);
    assert.doesNotMatch(stopped.output, /: passed/);
    assert.ok(state().calls.every(({ method }) => method === 'GET'));
  }
});

test('Clerk: works without the secret key when clerk.env says that the session token carries the claims', async () => {
  plantInVercel({ noClerkKey: true });
  saveClerk(CLERK_KEY, 'CLERK_SESSION_CLAIMS=on\n');
  const plan = await start('go-online.mjs', ['--plan', '--private-try-out']);
  assert.match(plan.output, /setting CLERK_SESSION_CLAIMS: not secret/);
  assert.match(plan.output, /check {2}The claims email, email_verified and name.*no secret key is needed/);
  assert.doesNotMatch(plan.output, /TO DO {2}The secret key of Clerk/);
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.match(output, /CLERK_SECRET_KEY: not needed, CLERK_SESSION_CLAIMS=on/);
  const api = state().projects[0].envs;
  assert.equal(api.find(({ key }) => key === 'CLERK_SESSION_CLAIMS').value, 'on');
  assert.ok(!api.some(({ key }) => key === 'CLERK_SECRET_KEY'));
  const check = programs().find(({ name }) => name === 'setup-check-config');
  assert.deepEqual([check.CLERK_KEY_ON_VERCEL, check.CLERK_SESSION_CLAIMS], ['', 'on']);

  // Taken back without adding the key: everything stops, and nothing changes online.
  saveClerk(CLERK_KEY);
  write(stateFile, JSON.stringify({ ...state(), calls: [] }));
  const stopped = await go();
  assert.equal(stopped.code, 1);
  assert.match(stopped.output, /secret key of Clerk is missing on Vercel/);
  assert.ok(state().calls.every(({ method }) => method === 'GET'));
});

test('Clerk: no secret key in the web project, and nothing that lets others say who signed in', async () => {
  await go();
  const good = state();
  for (const [index, key, says] of [[1, 'CLERK_SECRET_KEY', /CLERK_SECRET_KEY is set on Vercel in teamflow and must never be there/], [0, 'CLERK_ISSUER', /CLERK_ISSUER is set on Vercel/], [0, 'CLERK_API_URL', /CLERK_API_URL is set on Vercel/]]) {
    const changed = structuredClone(good);
    changed.projects[index].envs.push({ key, type: 'sensitive', target: ['production'] });
    write(stateFile, JSON.stringify(changed));
    assert.match((await go(['settings'])).output, says);
  }
});

testThatNothingLeaked();
