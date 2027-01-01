/** Days here are plain dates, "2026-12-30", without a time: the server already sorted the work into the reader's days. */

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (day: string, days: number) => new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/** 0 is Monday. */
export const weekday = (day: string) => (new Date(day).getUTCDay() + 6) % 7;

/** What day it is for the reader. */
export function today(now = new Date()): string {
  const [year, month, day] = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0"));
  return `${year}-${month}-${day}`;
}

export const earlier = (a: string, b: string) => (a < b ? a : b);

const LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
/** Without the comma that only some browsers write after the weekday. */
export const longDate = (day: string) => LONG.format(new Date(day)).replace(",", "");

/** The Mondays of the weeks that the range touches. */
export function weeksOf(from: string, to: string): string[] {
  const weeks = [];
  for (let monday = addDays(from, -weekday(from)); monday <= to; monday = addDays(monday, 7)) weeks.push(monday);
  return weeks;
}

/** The month over each week where a new one begins; none where the next name would touch it. */
export function monthLabels(weeks: readonly string[]): string[] {
  const starts = weeks.map((week, i) => i === 0 || week.slice(0, 7) !== weeks[i - 1].slice(0, 7));
  return weeks.map((week, i) => (starts[i] && !starts[i + 1] && !starts[i + 2] && i < weeks.length - 1 ? MONTH.format(new Date(week)) : ""));
}

const STEPS: Record<string, (day: string) => number> = {
  ArrowLeft: () => -7,
  ArrowRight: () => 7,
  ArrowUp: () => -1,
  ArrowDown: () => 1,
  Home: (day) => -weekday(day),
  End: (day) => 6 - weekday(day),
};

/** The day a key leads to, kept inside the range; null for other keys. */
export function dayAfterKey(key: string, day: string, range: { from: string; to: string }): string | null {
  const step = STEPS[key];
  if (!step) return null;
  const next = addDays(day, step(day));
  const inside = next >= range.from && next <= range.to;
  if (inside) return next;
  // Home and End stop at the edge; an arrow does not jump to another weekday.
  if (key === "Home") return range.from;
  return key === "End" ? range.to : day;
}
