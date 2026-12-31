import { hideValues } from '../safety/secret-scan.js';
import { modelSettings } from './settings.js';

/** What a route answers when there is no text. `status` is the HTTP status. */
export class ModelError extends Error {
  constructor(
    readonly status: 502 | 503,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ModelUnavailableError extends ModelError {
  constructor() {
    super(503, 'No language model is configured. Set GEMINI_API_KEY, OPENAI_API_KEY or OLLAMA_BASE_URL.');
  }
}

export class ModelCallFailedError extends ModelError {
  constructor(message?: string | null) {
    super(502, message || 'The language model provider could not be reached.');
  }
}

export class ModelResponseInvalidError extends ModelError {
  constructor(message = 'The language model returned an unusable plan.') {
    super(502, message);
  }
}

const TIMEOUT_NAMES = new Set(['TimeoutError', 'Timeout', 'APIConnectionTimeoutError']);
const BUSY_WORDS = /resource_exhausted|unavailable|deadline_exceeded|internal|aborted|timeout/i;
// Not \b: like Python, a letter of any language next to the number makes it part of a word.
const BUSY_CODES = /(?<![\p{L}\p{N}_])(?:429|500|502|503|504)(?![\p{L}\p{N}_])/u;
const BROKEN_CONNECTION = /^(?:fetch failed|terminated)$/;

/** The error, what caused it, and so on. The SDKs wrap network errors. */
function chain(error: unknown): Error[] {
  const found: Error[] = [];
  for (let next = error; next instanceof Error && !found.includes(next); next = next.cause) found.push(next);
  return found;
}

const isBrokenConnection = (error: Error) =>
  BROKEN_CONNECTION.test(error.message) || /^(?:E[A-Z]+|UND_ERR_[A-Z_]+)$/.test((error as { code?: string }).code ?? '');

/** Whether asking the same provider again makes sense. */
export function isTransientError(message: string, error?: unknown): boolean {
  if (chain(error).some((item) => TIMEOUT_NAMES.has(item.name) || isBrokenConnection(item))) return true;
  return BUSY_WORDS.test(message) || BUSY_CODES.test(message);
}

/** Google's SDK puts the whole JSON answer in the message; only its reason is useful. */
function googleReason(message: string): string | null {
  try {
    const { error } = JSON.parse(message) as { error?: { code?: number; status?: string; message?: string } };
    if (!error?.message) return null;
    return `${[error.code, error.status].filter(Boolean).join(' ')}: ${error.message}`;
  } catch {
    return null;
  }
}

/** The reason in one line, for logs and for people. Never contains one of our keys. */
export function describeError(error: unknown, env: Record<string, string | undefined>): string {
  const errors = chain(error);
  const message = errors[0]?.message ?? String(error);
  const code = errors.map((item) => (item as { code?: unknown }).code).find((item) => typeof item === 'string');
  const reason = googleReason(message) ?? message;
  return hideKeys(errors.some(isBrokenConnection) && code ? `${reason} (${code})` : reason, env);
}

/** The login inside an address, in every form a request can carry it. */
function loginIn(address: string): string[] {
  const { username, password } = URL.parse(address) ?? { username: '', password: '' };
  if (!password) return username ? [username] : [];
  const plain = [username, password].map(decoded);
  return [`${username}:${password}`, password, plain[1], Buffer.from(plain.join(':')).toString('base64')];
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function hideKeys(text: string, env: Record<string, string | undefined>): string {
  const { geminiKey, openaiKey, ollamaUrl } = modelSettings(env);
  return hideValues(text, [geminiKey, openaiKey, ...loginIn(ollamaUrl)], '***');
}
