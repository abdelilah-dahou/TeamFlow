import { readItemsQuery, readQuery, writeCursor } from './contributions-query.js';
import { addDays, isDay, levelOf, summarize, todayIn } from './days.js';

const YEAR = { from: '2026-01-01', to: '2026-12-31' };
const day = (date: string, count = 1, kind = 'commit') => ({ day: date, count, kind });

describe('the figures of a calendar', () => {
  it('have four shades', () => {
    expect([0, 1, 2, 3, 5, 6, 9, 10, 99].map(levelOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('add up the kinds of a day, and know the kinds without any', () => {
    const { days, total, active_days, by_kind } = summarize([day('2026-03-02', 2), day('2026-03-01'), day('2026-03-02', 1, 'review')], '2026-06-01', YEAR);
    expect(days).toEqual([{ date: '2026-03-01', count: 1, level: 1 }, { date: '2026-03-02', count: 3, level: 2 }]);
    expect([total, active_days]).toEqual([4, 2]);
    expect(by_kind).toEqual({ commit: 3, pull_request: 0, review: 1, comment: 0, ticket_completed: 0, deployment: 0 });
  });

  it.each([
    ['today', '2026-03-01', 2], ['yesterday', '2026-03-02', 2], ['the day before', '2026-03-03', 0],
    ['in a range that is over', '2027-01-05', null],
  ])('with the last work %s: the row of days that goes on', (_name, today, current) => {
    // Over the end of February, and a longer row before it.
    const counts = ['2026-02-10', '2026-02-11', '2026-02-12', '2026-02-28', '2026-03-01'].map((date) => day(date));
    expect(summarize(counts, today, YEAR)).toMatchObject({ longest_streak: 3, current_streak: current });
  });

  it('are zero without work', () => {
    expect(summarize([], '2026-03-01', YEAR)).toMatchObject({ total: 0, active_days: 0, longest_streak: 0, current_streak: 0, days: [] });
  });

  it('count days, not hours', () => {
    expect([addDays('2026-03-28', 2), addDays('2026-01-01', -1), addDays('2028-02-28', 1)]).toEqual(['2026-03-30', '2025-12-31', '2028-02-29']);
    expect(['2026-02-28', '2026-02-30', '2026-13-01', '0001-01-01', '2026-1-1', 5].map(isDay)).toEqual([true, false, false, false, false, false]);
    const midnight = new Date('2026-06-30T23:30:00Z');
    expect(['UTC', 'Europe/Paris', 'America/Los_Angeles'].map((zone) => todayIn(zone, midnight))).toEqual(['2026-06-30', '2026-07-01', '2026-06-30']);
  });
});

describe('a question about the calendar', () => {
  const NOW = new Date('2026-06-30T23:30:00Z');
  const refused = (query: object) => {
    try {
      readQuery(query as any, NOW);
      readItemsQuery(query as any);
    } catch (error) {
      return (error as any).getStatus();
    }
    return 'accepted';
  };

  it('is about the last year where the reader is, when it names no days', () => {
    expect(readQuery({ tz: 'Europe/Paris' }, NOW)).toMatchObject({ from: '2025-07-02', to: '2026-07-01', today: '2026-07-01', tz: 'Europe/Paris' });
    expect(readQuery({}, NOW)).toMatchObject({ to: '2026-06-30', tz: 'UTC' });
  });

  it.each(['Europe/Paris', 'Asia/Kolkata', 'Etc/GMT+5', 'UTC', 'America/Argentina/Buenos_Aires'])('may come from %s', (tz) => {
    expect(readQuery({ tz }, NOW).tz).toBe(tz);
  });

  it.each([
    { tz: '+05:00' }, { tz: 'Mars/Olympus' }, { tz: "UTC'; --" }, { tz: ['UTC', 'UTC'] }, { from: '2026-02-30' }, { from: 'yesterday' },
    { from: '2026-07-02', to: '2026-07-01' }, { from: '2020-01-01', to: '2026-01-01' }, { kind: 'like' }, { project: '0' }, { project: '1 OR 1' },
    { project: '99999999999' }, { limit: '101' }, { limit: '-1' }, { cursor: 'x' }, { cursor: '1-99999999999' }, { date: '2026-06-31' },
  ])('is refused with %j', (query) => {
    expect(refused(query)).toBe(400);
  });

  it('goes on after the last line of the page before', () => {
    const cursor = { at: NOW, id: 41 };
    expect(readItemsQuery({ cursor: writeCursor(cursor), limit: '5', date: '2026-06-30' })).toEqual({ cursor, limit: 5, date: '2026-06-30' });
    expect(readItemsQuery({})).toEqual({ cursor: undefined, limit: 25, date: undefined });
  });
});
