import { BadRequestException } from '@nestjs/common';
import { addDays, daysBetween, isDay, KINDS, todayIn, type Kind } from './days.js';

/** A year, a leap day, and the days that fill up its first and last week. */
const LONGEST_RANGE = 400;
const MOST_ITEMS = 100;
const ITEMS = 25;
const MAX_ID = 2 ** 31 - 1;

export type RawQuery = Record<string, unknown>;

/** Which work to show. */
export interface ContributionsQuery {
  from: string;
  to: string;
  tz: string;
  today: string;
  projectId?: number;
  kind?: Kind;
}

/** The place in the list after which the next page starts. */
export interface Cursor {
  at: Date;
  id: number;
}

export interface ItemsQuery {
  date?: string;
  cursor?: Cursor;
  limit: number;
}

const refuse = (detail: string) => new BadRequestException({ detail });

/**
 * A name such as "Europe/Paris". Not an offset such as "+05:00": PostgreSQL reads its sign the
 * other way round.
 */
function readTimeZone(value: unknown): string {
  if (value === undefined || value === '') return 'UTC';
  try {
    if (typeof value !== 'string' || !/^[A-Za-z][\w+/-]{0,63}$/.test(value)) throw new RangeError();
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    throw unknownTimeZone();
  }
}

export const unknownTimeZone = () => refuse('tz must be the name of a time zone, such as Europe/Paris.');

function readDay(value: unknown, name: string): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (!isDay(value)) throw refuse(`${name} must be a day, such as 2026-12-30.`);
  return value;
}

function readNumber(value: unknown, name: string, most: number): number | undefined {
  if (value === undefined || value === '') return undefined;
  const number = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : 0;
  if (number < 1 || number > most) throw refuse(`${name} must be a number from 1 to ${most}.`);
  return number;
}

function readKind(value: unknown): Kind | undefined {
  if (value === undefined || value === '') return undefined;
  const kind = KINDS.find((one) => one === value);
  if (!kind) throw refuse(`kind must be one of: ${KINDS.join(', ')}.`);
  return kind;
}

/** Without dates: the year that ends today, where the reader is. */
export function readQuery(query: RawQuery, now: Date): ContributionsQuery {
  const tz = readTimeZone(query.tz);
  const today = todayIn(tz, now);
  const to = readDay(query.to, 'to') ?? today;
  const from = readDay(query.from, 'from') ?? addDays(to, -364);
  if (from > to) throw refuse('from must not be after to.');
  if (daysBetween(from, to) >= LONGEST_RANGE) throw refuse(`At most ${LONGEST_RANGE} days can be shown at once.`);
  return { from, to, tz, today, projectId: readNumber(query.project, 'project', MAX_ID), kind: readKind(query.kind) };
}

export const writeCursor = ({ at, id }: Cursor) => `${at.getTime()}-${id}`;

function readCursor(value: unknown): Cursor | undefined {
  if (value === undefined || value === '') return undefined;
  const [, at, id] = (typeof value === 'string' && /^(\d{1,13})-(\d{1,10})$/.exec(value)) || [];
  if (!at || Number(id) > MAX_ID) throw refuse('cursor must be the next_cursor of the page before.');
  return { at: new Date(Number(at)), id: Number(id) };
}

export const readItemsQuery = (query: RawQuery): ItemsQuery => ({
  date: readDay(query.date, 'date'),
  cursor: readCursor(query.cursor),
  limit: readNumber(query.limit, 'limit', MOST_ITEMS) ?? ITEMS,
});
