// Who sees which work of the AI agents, and on which day, on a real, throwaway database:
//   DATABASE_URL=postgres://.../test_teamflow npm run test:custom-agents
import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { agentUser } from '../../dist/engine/registry/agent-users.js';
import { call, db, stop, workspace } from './kit.mjs';

let shop;
let qa;
let number = 0;
beforeEach(async () => {
  shop = await workspace();
  qa = await agentUser({ db, env: {}, now: () => new Date() }, 'qa', shop.org.id);
});
after(stop);

/** A piece of work, as the recording would have written it. */
function work(at, more = {}) {
  number += 1;
  const { in: place = shop, ...fields } = more;
  return db.contribution.create({
    data: {
      organizationId: place.org.id, projectId: place.project.id, agentId: qa.id, kind: 'commit',
      sourceKey: `commit:${number}`, title: `Work ${number}`, occurredAt: new Date(at), ...fields,
    },
  });
}

async function read(path, { as = shop.owner, status = 200 } = {}) {
  const answer = await call('get', path, { token: as.token });
  assert.equal(answer.status, status, JSON.stringify(answer.body));
  return answer.body;
}
const MARCH = 'from=2026-03-01&to=2026-03-31';
const overview = (query = MARCH, more) => read(`contributions?${query}`, more);
const ofQa = (query = MARCH, more) => read(`qa/contributions?${query}`, more);
const daysOf = ({ days }) => days.map(({ date, count }) => [date, count]);
const card = ({ agents }, key) => agents.find(({ agent_key }) => agent_key === key);

describe('who sees the work', () => {
  it('needs a sign-in', async () => {
    assert.equal((await call('get', 'contributions')).status, 401);
    assert.equal((await call('get', 'qa/contributions')).status, 401);
  });

  it('never shows one workspace to another', async () => {
    const other = await workspace();
    const agent = await shop.agent();
    const { agentKey } = await db.user.findUniqueOrThrow({ where: { id: agent.userId } });
    await work('2026-03-02T10:00:00Z');
    await work('2026-03-02T11:00:00Z', { agentId: agent.userId });
    for (const as of [other.owner, other.member, await shop.stranger()]) {
      const all = await overview(MARCH, { as });
      assert.deepEqual([all.totals.contributions, all.totals.active_agents, all.days, all.agents.length], [0, 0, [], 10]);
      assert.equal(JSON.stringify(all).includes(agentKey), false);
      const one = await ofQa(MARCH, { as });
      assert.deepEqual([one.summary.total, one.days, one.items], [0, [], []]);
      await read(`${agentKey}/contributions`, { as, status: 404 });
      await overview(`${MARCH}&project=${shop.project.id}`, { as, status: 404 });
      await ofQa(`${MARCH}&project=${shop.project.id}`, { as, status: 404 });
    }
    assert.equal((await overview()).totals.contributions, 2);
  });

  it('shows a member only the projects they may open, in every figure', async () => {
    const hidden = await db.project.create({ data: { name: 'Secret', ownerId: shop.owner.id, organizationId: shop.org.id } });
    await db.projectMember.create({ data: { projectId: shop.project.id, userId: shop.member.id } });
    await work('2026-03-02T10:00:00Z');
    await work('2026-03-02T11:00:00Z', { projectId: hidden.id });
    await work('2026-03-03T11:00:00Z', { projectId: hidden.id, kind: 'review', title: 'Secret review' });
    const as = shop.member;
    const all = await overview(MARCH, { as });
    assert.deepEqual([all.totals.contributions, all.totals.by_kind.review, daysOf(all)], [1, 0, [['2026-03-02', 1]]]);
    const qaCard = card(all, 'qa');
    assert.deepEqual([qaCard.total, qaCard.active_days, qaCard.longest_streak, qaCard.last_active_at], [1, 1, 1, '2026-03-02T10:00:00.000Z']);
    const one = await ofQa(MARCH, { as });
    assert.deepEqual([one.summary.total, daysOf(one), one.items.length, one.next_cursor], [1, [['2026-03-02', 1]], 1, null]);
    assert.equal(JSON.stringify([all, one]).includes('Secret'), false);
    await overview(`project=${hidden.id}`, { as, status: 404 });
    await ofQa(`project=${hidden.id}`, { as, status: 404 });
    assert.deepEqual([(await overview()).totals.contributions, (await ofQa()).summary.total], [3, 3]);
    assert.equal((await overview(`${MARCH}&project=${hidden.id}`)).totals.contributions, 2);
  });

  it('shows a member without any project nothing at all', async () => {
    await work('2026-03-02T10:00:00Z');
    const newcomer = await shop.join('newcomer', 'member');
    assert.equal((await overview(MARCH, { as: newcomer })).totals.contributions, 0);
    assert.deepEqual((await ofQa(MARCH, { as: newcomer })).items, []);
  });
});

describe('the days', () => {
  it('begin at midnight where the reader is', async () => {
    await work('2026-03-09T23:30:00Z');
    await work('2026-03-10T00:30:00Z');
    const on = async (tz) => daysOf(await ofQa(`${MARCH}&tz=${tz}`));
    assert.deepEqual(await on('UTC'), [['2026-03-09', 1], ['2026-03-10', 1]]);
    assert.deepEqual(await on('Europe/Paris'), [['2026-03-10', 2]]);
    assert.deepEqual(await on('America/New_York'), [['2026-03-09', 2]]);
    assert.deepEqual(daysOf(await overview(`${MARCH}&tz=Europe/Paris`)), [['2026-03-10', 2]]);
  });

  it('keep their edges in the far time zones', async () => {
    await work('2026-02-28T10:30:00Z'); // 1 March, 00:30 on Kiritimati
    await work('2026-04-01T10:30:00Z'); // 31 March, 23:30 on Pago Pago
    const on = async (tz) => daysOf(await ofQa(`${MARCH}&tz=${tz}`));
    assert.deepEqual(await on('Pacific/Kiritimati'), [['2026-03-01', 1]]);
    assert.deepEqual(await on('Pacific/Pago_Pago'), [['2026-03-31', 1]]);
    assert.deepEqual(await on('UTC'), []);
  });

  it('are right on both sides of a change of clocks', async () => {
    // Paris: 29 March 2026 has 23 hours, 25 October has 25.
    await work('2026-03-28T22:59:00Z'); // 28 March, 23:59
    await work('2026-03-28T23:00:00Z'); // 29 March, 00:00
    await work('2026-03-29T21:59:00Z'); // 29 March, 23:59
    await work('2026-03-29T22:00:00Z'); // 30 March, 00:00
    await work('2026-10-24T22:00:00Z'); // 25 October, 00:00
    await work('2026-10-25T22:59:00Z'); // 25 October, 23:59
    await work('2026-10-25T23:00:00Z'); // 26 October, 00:00
    const { days, summary } = await ofQa('from=2026-03-01&to=2026-12-31&tz=Europe/Paris');
    assert.deepEqual(daysOf({ days }), [['2026-03-28', 1], ['2026-03-29', 2], ['2026-03-30', 1], ['2026-10-25', 2], ['2026-10-26', 1]]);
    assert.equal(summary.longest_streak, 3);
    const { items } = await ofQa('from=2026-03-01&to=2026-12-31&tz=Europe/Paris&date=2026-10-25');
    assert.deepEqual(items.map(({ occurred_at }) => occurred_at), ['2026-10-25T22:59:00.000Z', '2026-10-24T22:00:00.000Z']);
  });

  it('refuse what is not a question', async () => {
    for (const query of ['tz=Mars/Olympus', 'tz=%2B05:00', 'from=2026-02-30', 'kind=like', 'project=x', 'from=2020-01-01']) {
      await overview(query, { status: 400 });
      await ofQa(query, { status: 400 });
    }
    await ofQa('cursor=x', { status: 400 });
    await ofQa('date=today', { status: 400 });
  });
});

describe('the list and the figures', () => {
  it('goes through every page once, also when work happened at the same moment', async () => {
    const made = [];
    for (const at of ['05', '04', '04', '04', '03']) made.push((await work(`2026-03-${at}T10:00:00Z`)).id);
    const expected = [made[0], made[3], made[2], made[1], made[4]];
    const seen = [];
    let cursor = '';
    do {
      const page = await ofQa(`${MARCH}&limit=2&cursor=${cursor}`);
      seen.push(...page.items.map(({ id }) => id));
      assert.equal(page.summary.total, 5);
      cursor = page.next_cursor;
    } while (cursor);
    assert.deepEqual(seen, expected);
  });

  it('shows one day in the list, and leaves the calendar whole', async () => {
    const ticket = await shop.ticket(null);
    await work('2026-03-04T10:00:00Z', { taskId: ticket.id, url: 'https://github.com/acme/shop/commit/1', title: 'Add the cart' });
    await work('2026-03-05T10:00:00Z', { kind: 'review' });
    const { items, days, summary } = await ofQa(`${MARCH}&date=2026-03-04`);
    assert.deepEqual(items.map(({ id, ...item }) => item), [{
      kind: 'commit', title: 'Add the cart', url: 'https://github.com/acme/shop/commit/1', occurred_at: '2026-03-04T10:00:00.000Z',
      project_id: shop.project.id, project_name: 'Shop', task_id: ticket.id,
    }]);
    assert.deepEqual([days.length, summary.total], [2, 2]);
    assert.deepEqual((await ofQa(`${MARCH}&kind=review`)).summary.by_kind, { commit: 0, pull_request: 0, review: 1, comment: 0, ticket_completed: 0, deployment: 0 });
  });

  it('counts a ticket of several agents once for the workspace, and for each of them', async () => {
    const pm = await agentUser({ db, env: {}, now: () => new Date() }, 'pm', shop.org.id);
    const done = (agentId, day) => work(`2026-03-${day}T10:00:00Z`, { agentId, kind: 'ticket_completed', sourceKey: `done:7:${agentId}` });
    await done(qa.id, '04');
    await done(pm.id, '05');
    const all = await overview();
    assert.deepEqual([all.totals.contributions, all.totals.active_agents, daysOf(all)], [1, 2, [['2026-03-04', 1]]]);
    assert.deepEqual([card(all, 'qa').total, card(all, 'pm').total], [1, 1]);
  });

  it('keeps an agent that was switched off, and tells its title only to those who set it up', async () => {
    const { userId } = await shop.agent();
    await db.user.update({ where: { id: userId }, data: { isActive: false } });
    const titles = {};
    for (const who of ['owner', 'member']) {
      const custom = (await overview(MARCH, { as: shop[who] })).agents.find(({ is_custom }) => is_custom);
      assert.equal(custom.is_active, false);
      titles[who] = custom.title;
    }
    assert.deepEqual(titles, { owner: 'Writes release notes', member: '' });
  });

  it('shows the built-in agents before their first work', async () => {
    const all = await overview('');
    assert.equal(all.agents.length, 10);
    assert.deepEqual(card(all, 'devops').current_streak, 0);
    assert.deepEqual((await read('devops/contributions')).items, []);
    await read('nobody/contributions', { status: 404 });
  });
});
