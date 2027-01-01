import { PulseService } from './pulse.service.js';

const DAY = '2026-05-05';
const inWorkspace = (organizationId: number) => ({ id: 3, role: 'member', organizationId });

/** The tables of the service, where a row is found as PostgreSQL would: by every value that is asked for. */
function setup() {
  const notes: any[] = [];
  const sessions: any[] = [];
  const same = (row: any, where: any) =>
    Object.entries(where).every(([key, value]: [string, any]) =>
      value instanceof Date ? row[key].getTime() === value.getTime() : value?.in ? value.in.includes(row[key]) : row[key] === value);
  const add = (rows: any[], data: any) => {
    rows.push({ id: rows.length + 1, createdAt: new Date(0), updatedAt: new Date(0), ...data });
    return rows.at(-1);
  };
  const db = {
    pulseNote: {
      findFirst: async ({ where }: any) => notes.find((row) => same(row, where)) ?? null,
      upsert: async ({ where, update, create }: any) => {
        const found = notes.find((row) => same(row, Object.values(where)[0]));
        return found ? Object.assign(found, update) : add(notes, create);
      },
    },
    pulseFocusSession: {
      findFirst: async ({ where }: any) => sessions.find((row) => same(row, where)) ?? null,
      create: async ({ data }: any) => add(sessions, data),
    },
  };
  return new PulseService(db as any);
}

it('keeps one note a day for each workspace of a person', async () => {
  const pulse = setup();
  await pulse.updateNote(inWorkspace(1), { date: DAY, body: 'first workspace' });
  await pulse.updateNote(inWorkspace(2), { date: DAY, body: 'second workspace' });
  await pulse.updateNote(inWorkspace(2), { date: DAY, body: 'second workspace, later' });
  expect(await pulse.getNote(inWorkspace(1), DAY)).toMatchObject({ id: 1, body: 'first workspace' });
  expect(await pulse.getNote(inWorkspace(2), DAY)).toMatchObject({ id: 2, body: 'second workspace, later' });
});

it('allows one running focus session for each workspace of a person', async () => {
  const pulse = setup();
  await pulse.startFocusSession(inWorkspace(1), {});
  await pulse.startFocusSession(inWorkspace(2), {});
  await expect(pulse.startFocusSession(inWorkspace(2), {})).rejects.toThrow('existing focus session');
});
