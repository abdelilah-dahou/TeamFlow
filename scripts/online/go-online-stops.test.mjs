// Every part of going online gets a planted failure: it must stop there and say why.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLERK_KEY, CLERK_SECRET, clerkKey, DONE, go, goForReal, made, online, plantFile, plantInVercel, saveClerk, secrets, settings, state, stateFile, supabase, testThatNothingLeaked, write } from './stand-ins/going-online.mjs';

/** Each stops at its part, says why, and nothing after it happens. */
const PLANTED = [
  { title: 'Data API still on', part: 'owner', forReal: true, plant: () => (supabase.dataApi = 'closed'), says: /Enable Data API: off.*The owner changes it at https/ },
  { title: 'unencrypted connections allowed', part: 'owner', forReal: true, plant: () => (supabase.encryptedOnly = false), says: /Enforce SSL/ },
  { title: 'Supabase paused', part: 'owner', plant: () => (supabase.dataApi = 'paused'), says: /did not answer as expected.*Resume project/ },
  { title: 'no publishable key', part: 'owner', plant: () => rmSync(join(online, 'public.env')), says: /needs SUPABASE_PUBLISHABLE_KEY/ },
  { title: 'no database password', part: 'owner', plant: () => write(join(secrets, 'teamflow-db.env'), 'TEAMFLOW_OWNER_PASSWORD=\n'), says: /PASSWORD is missing/ },
  { title: 'no certificate', part: 'owner', plant: () => rmSync(join(secrets, 'supabase-ca.crt')), says: /supabase-ca\.crt is missing/ },
  { title: 'development keys of Clerk, but not as a try-out', part: 'owner', forReal: true, plant: () => {}, says: /development key \(pk_test_\).*--private-try-out/ },
  { title: 'production keys of Clerk on a vercel.app address', part: 'owner', plant: () => saveClerk(clerkKey('live')), says: /production key \(pk_live_\).*vercel\.app.*domain of your own/ },
  { title: 'no clerk.env', part: 'owner', plant: () => rmSync(join(online, 'clerk.env')), says: /clerk\.env in .* needs NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/ },
  ...['', 'pk_test_', CLERK_KEY.slice(0, -6), `${CLERK_KEY}x`, clerkKey('test', 'x; script-src *'), 'pk_other_abc'].map((key, index) => (
    { title: `a publishable key that is not whole (${index + 1})`, part: 'owner', plant: () => saveClerk(key), says: /clerk\.env in .* needs NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/ })),
  { title: 'the secret key of Clerk in the place of the public one', part: 'owner', plant: () => saveClerk(CLERK_SECRET), says: /clerk\.env holds a secret key.*only on Vercel/ },
  { title: 'the secret key of Clerk beside the public one', part: 'owner', plant: () => saveClerk(CLERK_KEY, `CLERK_SECRET_KEY=${CLERK_SECRET}\n`), says: /clerk\.env holds a secret key/ },
  { title: 'no secret key of Clerk on Vercel', part: 'settings', plant: () => plantInVercel({ noClerkKey: true }), says: /secret key of Clerk is missing on Vercel.*CLERK_SECRET_KEY.*https:\/\/vercel\.com\/asta-builds-projects\/teamflow-api\/settings/ },
  { title: 'no secret key of Clerk, and the claims switched off', part: 'settings', plant: () => (saveClerk(CLERK_KEY, 'CLERK_SESSION_CLAIMS=off\n'), plantInVercel({ noClerkKey: true })), says: /secret key of Clerk is missing on Vercel.*CLERK_SESSION_CLAIMS=on/ },
  { title: 'a mistyped word about the claims', part: 'owner', plant: () => saveClerk(CLERK_KEY, 'CLERK_SESSION_CLAIMS=yes\n'), says: /CLERK_SESSION_CLAIMS in clerk\.env must be "on" or "off"/ },
  { title: 'another Vercel team', part: 'projects', plant: () => plantInVercel({ otherTeam: true }), says: /not signed in to the Vercel team asta-builds-projects/ },
  { title: 'a stranger\'s project with our name', part: 'projects', plant: () => write(stateFile, JSON.stringify({ calls: [], projects: [{ id: 'prj_9', name: 'teamflow', accountId: 'team_invented', createdAt: Date.now(), envs: [], domains: [] }] })), says: /already has a project teamflow that this command did not make/, projects: 1 },
  { title: 'Vercel makes no project', part: 'projects', plant: () => plantInVercel({ refuse: '/v11/projects' }), says: /Vercel refused/, projects: 0 },
  { title: 'protection not kept', part: 'projects', plant: () => plantInVercel({ ignores: 'ssoProtection' }), says: /did not keep these settings of teamflow-api: ssoProtection/ },
  { title: 'settings refused, with the secrets repeated', part: 'settings', plant: () => plantInVercel({ refuse: '/env', method: 'POST' }), says: /Vercel refused: .*it broke/ },
  { title: 'a setting lost', part: 'settings', plant: () => plantInVercel({ loses: 'CRON_SECRET' }), says: /CRON_SECRET did not arrive/ },
  { title: 'a secret that can be read', part: 'settings', plant: () => plantInVercel({ readable: 'JWT_SECRET' }), says: /JWT_SECRET did not arrive, or a secret can still be read/ },
  { title: 'the API does not build', part: 'check', plant: () => write(plantFile, '{"fails":"build"}'), says: /could not be built/ },
  { title: 'wrong settings', part: 'check', plant: () => write(plantFile, '{"fails":"setup-check-config"}'), says: /settings are not right/ },
  { title: 'a migration fails', part: 'migrate', plant: () => write(plantFile, '{"fails":"migrate"}'), says: /tables could not be made/ },
  { title: 'an open table', part: 'access', plant: () => write(plantFile, '{"fails":"access"}'), says: /access rules of the database are not right/ },
  { title: 'the API does not go online', part: 'api', plant: () => write(plantFile, '{"fails":"deploy-api"}'), says: /teamflow-api did not go online/ },
  { title: 'the web app does not go online', part: 'web', plant: () => write(plantFile, '{"fails":"deploy-web"}'), says: /teamflow did not go online/ },
  { title: 'the outside check fails', part: 'outside', plant: () => write(plantFile, '{"fails":"outside"}'), says: /check from outside found a problem/ },
];
for (const { title, part, plant, says, projects, forReal } of PLANTED) {
  test(`stops at "${part}": ${title}`, async () => {
    plant();
    const { code, output } = await (forReal ? goForReal() : go());
    assert.equal(code, 1, output);
    assert.match(output, says);
    assert.match(output.trim().split('\n').at(-1), /^STOPPED: [^\n]+$/);
    assert.deepEqual([...output.matchAll(/^(\w+): passed$/gm)].map(([, name]) => name), DONE.slice(0, DONE.indexOf(part)));
    if (part === 'owner') assert.deepEqual(state().calls, []);
    if (projects !== undefined) assert.equal(state().projects.length, projects);
  });
}

testThatNothingLeaked();
