// Proves that check-access.mjs notices an open door: opens one at a time in a throwaway
// database, expects the check to fail and to name it, and closes it again.
//   DIRECT_URL  address of teamflow_owner, after db:api-roles, db:setup and db:migrate
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connect, required } from './connect.mjs';

if (!/check|test/i.test(new URL(required('DIRECT_URL')).pathname)) {
  throw new Error('Refusing to run: DIRECT_URL must name a throwaway check/test database');
}
const DOORS = [
  ['a table without row security', 'CREATE TABLE public.door (id int)', 'DROP TABLE public.door', 'table door: row security is off'],
  ['a table the API may read', 'GRANT SELECT ON public.tasks_task TO anon', 'REVOKE ALL ON public.tasks_task FROM anon', 'table tasks_task: anon may SELECT'],
  ['a policy', 'CREATE POLICY door ON public.tasks_task USING (true)', 'DROP POLICY door ON public.tasks_task', 'table tasks_task: has a policy'],
  ['work of agents that the app may change', 'GRANT UPDATE ON public.agents_contribution TO teamflow_app', 'REVOKE UPDATE ON public.agents_contribution FROM teamflow_app', 'table agents_contribution: teamflow_app may UPDATE'],
  ['a sequence', 'GRANT USAGE ON SEQUENCE public.tasks_task_id_seq TO authenticated', 'REVOKE ALL ON SEQUENCE public.tasks_task_id_seq FROM authenticated', 'sequence tasks_task_id_seq: authenticated may USAGE'],
  ['a function', 'CREATE FUNCTION public.door() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$; GRANT EXECUTE ON FUNCTION public.door() TO service_role', 'DROP FUNCTION public.door()', 'service_role may run it'],
];
const script = fileURLToPath(new URL('check-access.mjs', import.meta.url));
const check = () => spawnSync(process.execPath, [script], { encoding: 'utf8', env: { ...process.env, REQUIRE_API_ROLES: '1' } });

const db = await connect('DIRECT_URL');
const wrong = [];
try {
  if (check().status !== 0) wrong.push('the database was not closed before the test');
  for (const [name, open, close, expected] of DOORS) {
    await db.query(open);
    const { status, stderr } = check();
    await db.query(close);
    if (status === 0 || !stderr.includes(expected)) wrong.push(`${name} was not noticed`);
    else console.log(`ok  ${name} is noticed`);
  }
  if (check().status !== 0) wrong.push('the database was not closed after the test');
} finally {
  await db.end();
}
for (const text of wrong) console.error(text);
process.exitCode = wrong.length ? 1 : 0;
