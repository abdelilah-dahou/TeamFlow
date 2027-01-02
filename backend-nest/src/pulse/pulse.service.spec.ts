import { visibleTasks } from '../common/access.js';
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

describe('a ticket of a project the person can no longer open', () => {
  const person = inWorkspace(1);
  const task = { id: 8, title: 'Secret ticket', status: 'todo', projectId: 2, project: { name: 'Secret project' } };
  const session = {
    id: 4, userId: 3, organizationId: 1, status: 'active', planItemId: 5, planItem: { id: 5, taskId: 8, task },
    startedAt: new Date(0), lastResumedAt: null, elapsedSeconds: 60, createdAt: new Date(0), updatedAt: new Date(0),
  };

  function withTicket(visible: boolean) {
    const planItems = vi.fn().mockResolvedValue([]);
    const db = {
      pulsePlanItem: { findMany: planItems },
      task: { findMany: async () => [], findFirst: async ({ where }: any) => (visible && where.id === 8 && where.project ? { id: 8 } : null) },
      pulseNote: { findFirst: async () => null },
      pulseFocusSession: {
        findFirst: async () => session, findMany: async () => [session], findUnique: async () => session,
        update: async ({ data }: any) => ({ ...session, ...data }),
      },
    };
    return { planItems, pulse: new PulseService(db as any) };
  }

  it('is not asked for in the plan of the day or the week', async () => {
    const { planItems, pulse } = withTicket(false);
    await pulse.getDashboard(person, DAY);
    await pulse.getPlanItems(person, DAY);
    expect(planItems).toHaveBeenCalledTimes(3);
    for (const [{ where }] of planItems.mock.calls) expect(where.task).toEqual(visibleTasks(person));
  });

  it('is not named by a focus session, whose time still counts', async () => {
    const { pulse } = withTicket(false);
    const shown = [(await pulse.getDashboard(person, DAY)).current_session, await pulse.pauseFocusSession(person, 4), await pulse.completeFocusSession(person, 4)];
    expect(JSON.stringify(shown)).not.toContain('Secret');
    expect(shown.map((one) => one?.elapsed_seconds)).toEqual([60, 60, 60]);
    expect((await withTicket(true).pulse.getDashboard(person, DAY)).current_session?.task_title).toBe('Secret ticket');
  });
});
