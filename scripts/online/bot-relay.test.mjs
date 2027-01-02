// The relay to the owner's Orca bots: the seats, the switch, and the start on this computer. Everything is
// invented; no bot, no Orca and no real site is asked.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { box, git, go, goForReal, inventStarters, made, online, plantFile, programs, relay, repo, saveMadeAddress, settings, start, state, stateFile, testThatNothingLeaked, write } from './stand-ins/going-online.mjs';

const onVercel = (name) => state().projects[0].envs.find(({ key }) => key === name);
const names = () => programs().map(({ name }) => name);
const forget = () => rmSync(join(box, 'programs.json'), { force: true });
/** The site is online, and the address of its API is the one of the invented API. */
async function siteOnline() {
  const { code, output } = await go();
  assert.equal(code, 0, output);
  saveMadeAddress();
  forget();
}

test('make-bots passes on what was asked, as the owner role, only when the tables are ready', async () => {
  assert.match((await start('make-bots.mjs', ['--plan', '--account', '7'])).output, /tables are not ready yet/);
  await siteOnline();
  assert.doesNotMatch((await start('make-bots.mjs', ['--plan', '--account', '7'])).output, /Next:/);
  assert.match((await start('make-bots.mjs', ['--account', '7'])).output, /Next: .*relay-on/);
  assert.deepEqual(programs().map(({ name, args, has }) => [name, ...args, has.DIRECT_URL, has.DATABASE_URL]), [
    ['setup-make-bots', '--plan', '--account', '7', true, false],
    ['setup-make-bots', '--account', '7', true, false],
  ]);
  write(plantFile, '{"fails":"setup-make-bots"}');
  const { code, output } = await start('make-bots.mjs', ['--account', '7']);
  assert.equal(code, 1);
  assert.match(output, /No seat was made/);
});

test('relay-on: two settings and only the API again; relay-off: the same way back, with the same secret', async () => {
  await siteOnline();
  const others = () => state().projects.map(({ envs }) => envs.filter(({ key }) => !key.startsWith('BOT_RELAY')));
  const before = others();
  const on = await goForReal(['relay-on']);
  assert.equal(on.code, 0, on.output);
  assert.match(on.output, /for workspace 12.*[\s\S]*The relay is open.*\n {2}node scripts\/online\/bot-relay\.mjs/);
  assert.deepEqual(names(), ['setup-bot-workspace', 'deploy-api']);
  assert.deepEqual([onVercel('BOT_RELAY_SECRET').type, onVercel('BOT_RELAY_SECRET').value, onVercel('BOT_RELAY_WORKSPACE_ID').value], ['sensitive', undefined, '12']);
  assert.deepEqual(others(), before);
  const file = settings('relay.env');
  assert.deepEqual([file.BOT_RELAY_ENABLED, file.TEAMFLOW_URL, file.BOT_RELAY_SECRET.length], ['true', made().projects.api.address, 64]);
  assert.equal(settings('api.env').BOT_RELAY_SECRET, file.BOT_RELAY_SECRET);

  const later = await go(['settings']);
  assert.equal(later.code, 0, later.output);
  assert.equal(settings('api.env').BOT_RELAY_WORKSPACE_ID, '12', 'a later version keeps the relay on');
  await go(['check', 'migrate', 'access', 'api', 'web', 'outside']);
  saveMadeAddress();

  forget();
  const off = await goForReal(['relay-off']);
  assert.equal(off.code, 0, off.output);
  assert.match(off.output, /The relay is closed/);
  assert.deepEqual(names(), ['deploy-api']);
  assert.equal(onVercel('BOT_RELAY_WORKSPACE_ID').value, '0');
  assert.equal(settings('relay.env').BOT_RELAY_ENABLED, 'false');
  assert.match((await start('go-online.mjs', ['--plan'])).output, /Bot relay: off/);

  const again = await goForReal(['relay-on']);
  assert.equal(again.code, 0, again.output);
  assert.equal(settings('relay.env').BOT_RELAY_SECRET, file.BOT_RELAY_SECRET);

  // A lost secret is replaced by the next relay-on, and never sent as an empty one.
  rmSync(join(online, 'relay.env'));
  assert.match((await go(['settings'])).output, /relay\.env is missing.*Run relay-on/);
  await go();
  saveMadeAddress();
  assert.match((await goForReal(['relay-on'])).output, /This version is not the one online/);
});

test('relay-on stops before any change when something is not ready', async () => {
  const nothingChanged = async (says) => {
    const calls = state().calls.length;
    const { code, output } = await goForReal(['relay-on']);
    assert.equal(code, 1);
    assert.match(output, says);
    assert.match(output, /Nothing was changed\.\s*$/);
    assert.equal(state().calls.length, calls);
    assert.ok(!existsSync(join(online, 'relay.env')));
    assert.equal(made().relayWorkspace, undefined);
  };
  assert.match((await goForReal(['relay-off'])).output, /never switched on\. Nothing was changed/);
  await siteOnline();
  write(plantFile, '{"noWorkspace":true}');
  await nothingChanged(/STOPPED: /);
  write(plantFile, '{"fails":"setup-bot-workspace"}');
  await nothingChanged(/STOPPED: /);
  write(plantFile, '{}');
  write(join(repo, 'backend-nest/src/more.ts'), 'more');
  git('add', '-A');
  git('commit', '-qm', 'another version');
  await nothingChanged(/not the one online/);
});

test('an API that does not take the secret, a switch changed on Vercel, and switching off with another version here', async () => {
  await siteOnline();
  relay.stuck = true;
  assert.match((await goForReal(['relay-on'])).output, /does not take the secret of the relay/);
  assert.ok(relay.asked > 5, 'it asks for a while, because a new version needs a moment');
  relay.stuck = false;
  assert.equal((await goForReal(['relay-on'])).code, 0);

  const changed = state();
  changed.projects[0].envs.find(({ key }) => key === 'BOT_RELAY_WORKSPACE_ID').value = '0';
  write(stateFile, JSON.stringify(changed));
  assert.match((await go()).output, /Somebody changed the bot relay on Vercel/);
  assert.equal(onVercel('BOT_RELAY_WORKSPACE_ID').value, '0');

  write(join(repo, 'backend-nest/src/more.ts'), 'even more');
  git('add', '-A');
  git('commit', '-qm', 'yet another version');
  const off = await goForReal(['relay-off']);
  assert.match(off.output, /does not start any more[\s\S]*not the one online.*none can reach them/);
  assert.equal(settings('relay.env').BOT_RELAY_ENABLED, 'false');
});

test('the start on this computer: no secret in an argument or the environment, and clear words when it cannot start', async () => {
  assert.match((await start('bot-relay.mjs', ['--practice'])).output, /not set up yet.*relay-on/);
  await siteOnline();
  await goForReal(['relay-on']);
  const secret = settings('relay.env').BOT_RELAY_SECRET;
  for (const args of [['--real'], ['--practice', 'x'], [secret], ['--practice', '--open']]) {
    const { code, output } = await start('bot-relay.mjs', args);
    assert.equal(code, 1);
    assert.match(output, /Nothing was started/);
  }
  inventStarters();
  const noted = () => JSON.parse(readFileSync(join(box, 'started.json'), 'utf8'));
  for (const [args, last] of [[[], 'relay.env'], [['--practice'], '--practice']]) {
    const { code, output } = await start('bot-relay.mjs', args);
    assert.equal(code, 3, output);
    const { program, args: given, environment } = noted();
    assert.equal(program, 'uv');
    assert.ok(given.at(-1).endsWith(last));
    assert.ok(given.includes('--locked') && given.includes('bot-relay'));
    assert.ok(!JSON.stringify([given, environment]).includes(secret));
  }
  for (const [args, command] of [[['--open'], 'node scripts/online/bot-relay.mjs'], [['--open', '--practice'], 'node scripts/online/bot-relay.mjs --practice']]) {
    await start('bot-relay.mjs', args);
    const { program, args: given } = noted();
    assert.equal(program, 'orca');
    assert.equal(given[given.indexOf('--command') + 1], command);
  }
});

testThatNothingLeaked();
