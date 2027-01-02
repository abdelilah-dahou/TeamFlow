/** Dates here are plain calendar days, "2026-12-30", without a time or a time zone. */

export const KINDS = ['commit', 'pull_request', 'review', 'comment', 'ticket_completed', 'deployment'] as const;
export type Kind = (typeof KINDS)[number];

/** So much work of one kind on one day. */
export interface DayCount {
  kind: string;
  day: string;
  count: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** From how many on a day gets the next of its four shades. */
const LEVELS = [1, 3, 6, 10];

export const levelOf = (count: number) => LEVELS.filter((from) => count >= from).length;

export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

/** True for a day that exists: not for "2026-02-30". */
export function isDay(text: unknown): text is string {
  if (typeof text !== 'string' || !/^(?:19|20|21)\d\d-\d\d-\d\d$/.test(text)) return false;
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

/** What day it is there now. */
export const todayIn = (timeZone: string, now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

function streaks(days: readonly string[], today: string, range: { from: string; to: string }) {
  let longest = 0;
  let length = 0;
  let last = '';
  for (const day of days) {
    length = last && addDays(last, 1) === day ? length + 1 : 1;
    longest = Math.max(longest, length);
    last = day;
  }
  // Today is not over: a day without work yet does not end it.
  const goesOn = last === today || last === addDays(today, -1);
  const showsToday = range.from <= today && today <= range.to;
  return { longest_streak: longest, current_streak: showsToday ? (goesOn ? length : 0) : null };
}

/** The figures and the calendar of some work. Days without any are left out. */
export function summarize(counts: readonly DayCount[], today: string, range: { from: string; to: string }) {
  const byDay = new Map<string, number>();
  const by_kind: Record<string, number> = Object.fromEntries(KINDS.map((kind) => [kind, 0]));
  let total = 0;
  for (const { kind, day, count } of counts) {
    byDay.set(day, (byDay.get(day) ?? 0) + count);
    by_kind[kind] += count;
    total += count;
  }
  const days = [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count, level: levelOf(count) }));
  return { total, by_kind, active_days: days.length, ...streaks(days.map(({ date }) => date), today, range), days };
}
