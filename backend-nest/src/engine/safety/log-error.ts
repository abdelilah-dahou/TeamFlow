import { describeError } from '../model/errors.js';
import { removeSecrets, sanitizeSensitiveData } from './secret-scan.js';

type Env = Record<string, string | undefined>;

const FRAMES = 6;

/** The message of a database error repeats the whole query, and its last line says what was wrong. */
const reasonOf = (error: Error, text: string) => (error.name.startsWith('Prisma') ? text.trim().split('\n').at(-1)! : text);

const clean = (text: string, env: Env) => removeSecrets(sanitizeSensitiveData(text, env));

/** What an expected error says, on one line and without secrets, for a log line of your own. */
export function errorText(error: unknown, env: Env = process.env): string {
  const text = describeError(error, env);
  return clean(error instanceof Error ? reasonOf(error, text) : text, env);
}

function describe(error: unknown, env: Env): string {
  const text = describeError(error, env);
  if (!(error instanceof Error)) return text;
  const { code } = error as { code?: unknown };
  const reason = reasonOf(error, text);
  const known = typeof code === 'string' && !reason.includes(code) ? ` (${code})` : '';
  const frames = (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line));
  return [`${error.name}: ${reason}${known}`, ...frames.slice(0, FRAMES)].join('\n');
}

/**
 * Writes an unexpected error to the log as text: what it says and where it happened. The error
 * itself can hold the whole request, with its token, or the data of a query.
 */
export function logError(what: string, error: unknown, env: Env = process.env): void {
  console.error(`${what} ${clean(describe(error, env), env)}`);
}
