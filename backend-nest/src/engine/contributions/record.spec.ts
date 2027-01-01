import { FakeDatabase } from '../../../test/fake-database.js';
import { recordContribution, recordInTransaction, recordTicketDone, type NewContribution } from './record.js';

const NOW = new Date('2026-01-01T12:00:00Z');
const work = (more: Partial<NewContribution> = {}): NewContribution => ({
  organizationId: 3, projectId: 5, taskId: 7, agentId: 12, kind: 'commit', sourceKey: 'commit:a', title: 'Totals', ...more,
});

function setup(rows = {}) {
  const db = new FakeDatabase(rows, () => NOW);
  return { db, rows: () => db.rows('contribution'), deps: { db: db.client, env: {}, now: () => NOW } };
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => { logged = vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

it('writes the same work once, with the time of the first time', async () => {
  const { deps, rows } = setup();
  await recordContribution(deps, work());
  await recordContribution({ ...deps, now: () => new Date(0) }, work());
  await recordContribution(deps, work({ sourceKey: 'commit:b', at: new Date(5) }));
  expect(rows().map(({ sourceKey, occurredAt }) => [sourceKey, occurredAt])).toEqual([['commit:a', NOW], ['commit:b', new Date(5)]]);
});

it('keeps secrets and too long texts out', async () => {
  const { deps, rows } = setup();
  const token = `ghp_${'a1B2'.repeat(9)}`;
  await recordContribution(deps, work({ title: `Use ${token}\0 ${'é'.repeat(300)}`, url: `https://example.test/${'x'.repeat(500)}` }));
  expect(rows()[0].title).not.toContain(token);
  expect(rows()[0].title).not.toContain('\0');
  expect(Array.from(rows()[0].title)).toHaveLength(255);
  expect(rows()[0].url).toBe('');
});

describe('when it cannot be written', () => {
  const failing = () => {
    const said: string[] = [];
    const db = {
      $executeRaw: async ([sql]: TemplateStringsArray) => void said.push(sql),
      contribution: { createMany: async () => { throw new Error('no such project'); }, findMany: async () => { throw new Error('no'); } },
    };
    return { said, deps: { db: db as any, env: {}, now: () => NOW } };
  };

  it('is logged, and the work goes on', async () => {
    const { deps } = failing();
    await recordContribution(deps, work());
    await recordTicketDone(deps, { id: 7, title: 'T', projectId: 5, organizationId: 3 });
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it('takes back only itself inside a transaction', async () => {
    const { deps, said } = failing();
    await recordInTransaction(deps, work());
    await recordInTransaction(deps, async () => { throw new Error('the look-up failed'); });
    const both = ['SAVEPOINT contribution', 'ROLLBACK TO SAVEPOINT contribution'];
    expect(said).toEqual([...both, ...both]);
  });
});

it('credits every agent of a closed ticket once, also when it is closed again', async () => {
  const { deps, rows } = setup();
  const ticket = { id: 7, title: 'Totals', projectId: 5, organizationId: 3 };
  await recordTicketDone(deps, ticket);
  expect(rows()).toEqual([]);
  await recordContribution(deps, work());
  await recordContribution(deps, work({ kind: 'comment', sourceKey: 'comment:1' }));
  await recordContribution(deps, work({ agentId: 15, kind: 'review', sourceKey: 'review:1' }));
  await recordContribution(deps, work({ agentId: 16, taskId: 8, sourceKey: 'commit:other' }));
  await recordTicketDone(deps, ticket);
  await recordContribution(deps, work({ agentId: 17, sourceKey: 'commit:later' }));
  await recordTicketDone(deps, ticket);
  const done = rows().filter(({ kind }) => kind === 'ticket_completed');
  expect(done.map(({ agentId }) => agentId)).toEqual([12, 15, 17]);
  expect(done[0]).toMatchObject({ sourceKey: 'done:7:12', title: 'Completed ticket #7: Totals', taskId: 7, projectId: 5, organizationId: 3 });
});
