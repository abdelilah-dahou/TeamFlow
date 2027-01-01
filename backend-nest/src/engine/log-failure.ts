import { removeSecrets, sanitizeSensitiveData } from './safety/secret-scan.js';

const LONGEST = 1000;

/**
 * Writes what went wrong into the log: the cleaned message only. The error itself can carry the
 * whole request, with its headers and body.
 */
export function logFailure(what: string, error: unknown, env: Record<string, string | undefined>): void {
  const { name = 'Error', message = String(error) } = (error ?? {}) as { name?: string; message?: string };
  console.error(`${what} ${name}: ${removeSecrets(sanitizeSensitiveData(message, env)).slice(0, LONGEST)}`);
}
