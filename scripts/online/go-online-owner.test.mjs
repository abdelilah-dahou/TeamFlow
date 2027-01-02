// What comes after going online: the owner's account, undoing it, and the owner's own two commands.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { box, go, made, MODEL_KEY, online, plantFile, plantInVercel, printed, programs, secrets, settings, start, state, stateFile, testThatNothingLeaked, write } from './stand-ins/going-online.mjs';

test('make-owner passes on what was asked, as the owner role, only when the tables are ready', async () => {
  assert.match((await start('make-owner.mjs', ['--list'])).output, /tables are not ready yet/);
  await go();
  rmSync(join(box, 'programs.json'));
  assert.equal((await start('make-owner.mjs', ['--list'])).code, 0);
  assert.match((await start('make-owner.mjs', ['--account', '7'])).output, /sign out and in again at https:\/\/teamflow-invented\.vercel\.app/);
  assert.deepEqual(programs().map(({ name, args, has }) => [name, ...args, has.DIRECT_URL, has.DATABASE_URL]), [
    ['setup-make-owner', '--list', true, false],
    ['setup-make-owner', '--account', '7', true, false],
  ]);
  write(plantFile, '{"fails":"setup-make-owner"}');
  const { code, output } = await start('make-owner.mjs', ['--account', '7']);
  assert.equal(code, 1);
  assert.match(output, /No account was changed/);
  const file = join(online, 'owner.env');
  write(file, readFileSync(file, 'utf8').replace('@127.0.0.1', '@db.example.invalid'));
  assert.match((await start('make-owner.mjs', ['--list'])).output, /does not point to the Supabase project/);
});

test('undo: lists, asks, and removes only what was made', async () => {
  await go();
  const other = state();
  other.projects.push({ id: 'prj_other', name: 'teamflow-other', accountId: 'team_invented', createdAt: 1, envs: [], domains: [] });
  write(stateFile, JSON.stringify(other));
  write(join(online, 'my-notes.txt'), 'not ours');
  assert.match((await start('undo.mjs', ['--list'])).output, /teamflow-api, with its settings and versions; teamflow, with/);
  assert.match((await start('undo.mjs', [], { ANSWERS: '["no"]' })).output, /Nothing was removed/);
  assert.equal(state().projects.length, 3);
  const kept = await start('undo.mjs', [], { ANSWERS: '["yes","no"]' });
  assert.equal(kept.code, 0, kept.output);
  assert.deepEqual(state().projects.map(({ name }) => name), ['teamflow-other']);
  assert.ok(existsSync(join(online, 'random.env')));
  assert.match((await go(['api'])).output, /has to pass first/);
  assert.equal((await start('undo.mjs', [], { ANSWERS: '["yes"]' })).code, 0);
  assert.deepEqual(readdirSync(online).sort(), ['clerk.env', 'made.json', 'my-notes.txt', 'public.env']);
});

test('undo: says so when Vercel keeps the project', async () => {
  await go();
  plantInVercel({ refuse: '/v9/projects/prj_1', method: 'DELETE' });
  const { code, output } = await start('undo.mjs', [], { ANSWERS: '["yes","yes"]' });
  assert.equal(code, 1);
  assert.match(output, /teamflow-api was not removed/);
  assert.ok(made().projects.api.id);
  assert.ok(existsSync(join(online, 'random.env')));
});

test('the owner\'s two commands', async () => {
  rmSync(join(online, 'gemini.env'));
  assert.match((await start('owner-first-admin.mjs')).output, /tables are not ready yet/);
  const wrong = await start('owner-gemini-key.mjs', [], { ANSWERS: '["short"]' });
  assert.match(wrong.output, /does not look like a Gemini key/);
  assert.ok(!existsSync(join(online, 'gemini.env')));
  assert.match((await start('owner-gemini-key.mjs', [MODEL_KEY])).output, /Do not write the key behind the command/);
  const saved = await start('owner-gemini-key.mjs', [], { ANSWERS: JSON.stringify([` ${MODEL_KEY} `]) });
  assert.equal(saved.code, 0, saved.output);
  assert.equal(settings('gemini.env').GEMINI_API_KEY, MODEL_KEY);
  await start('owner-gemini-key.mjs', [], { ANSWERS: '["no"]' });
  assert.equal(settings('gemini.env').GEMINI_API_KEY, MODEL_KEY);
  await go();
  rmSync(join(box, 'programs.json'));
  assert.match((await start('owner-first-admin.mjs', ['a-password'])).output, /without anything behind it/);
  // The pretend program repeats secrets; the real one never does, and its screen belongs to the owner.
  const noPasswords = await start('owner-first-admin.mjs');
  assert.equal(noPasswords.code, 1);
  assert.match(noPasswords.output, /Passwords are switched off\. Sign up with Clerk at https:\/\/teamflow-invented\.vercel\.app/);
  assert.deepEqual(programs(), []);
  const api = join(online, 'api.env');
  write(api, readFileSync(api, 'utf8').replace('PASSWORD_SIGN_IN=off', 'PASSWORD_SIGN_IN=on'));
  const quiet = printed.text;
  assert.match((await start('owner-first-admin.mjs')).output, /Now sign in at https:\/\/teamflow-invented\.vercel\.app/);
  printed.text = quiet;
  assert.deepEqual(programs().map(({ name }) => name), ['setup-first-admin']);
});

testThatNothingLeaked();
