import { anyCase, DIGIT, SPACE, WORD, WORD_START } from './unicode.js';
import { stripInvisibleUnicode } from './text-safety.js';

/** Recognizes text that looks like a password or key, before it leaves or enters a ticket. */

const NAMES = ['password', 'passwd', 'pwd', 'secret', 'token', 'api[_ -]?key', 'mot de passe'];
const QUOTE = `["']`;

// Catches common mistakes, not every secret. People are told to check as well.
const SECRET = new RegExp(
  [
    `${WORD_START}(?:gh[pousr]_|github_pat_|glpat-|xox[abeprs]-|sk-|sk_live_|rk_live_|whsec_|hf_)[${WORD}\\-]{12,}`,
    `${WORD_START}AIza[${WORD}\\-]{30,}`,
    `${WORD_START}(?:AKIA|ASIA)[A-Z0-9]{16}(?![${WORD}])`,
    `${WORD_START}eyJ[${WORD}\\-]{10,}\\.[${WORD}\\-]{10,}\\.[${WORD}\\-]{10,}`,
    '-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\\s\\S]*?-----END [A-Z ]*PRIVATE KEY-----)?',
    // An address with a password in it.
    `${WORD_START}[a-zA-Z\\u0130\\u0131\\u017F\\u212A][a-zA-Z\\u0130\\u0131\\u017F\\u212A0-9+.\\-]{0,40}://[^${SPACE}:/@]*:[^${SPACE}/@]+@`,
    `${WORD_START}${anyCase('bearer')}[${SPACE}]+[${WORD}.~+/\\-]{20,}`,
    // "password: ..." followed by something with a digit in it.
    `(?:${NAMES.map(anyCaseName).join('|')})${QUOTE}?[${SPACE}]*(?:[:=]|${anyCase('is')}(?![${WORD}]))[${SPACE}]*${QUOTE}?` +
      `(?=[^${SPACE}"']*[${DIGIT}])[^${SPACE}"']{8,}`,
  ].join('|'),
  'gu',
);

/** Leaves character classes such as [_ -] alone. */
function anyCaseName(name: string): string {
  return name.split(/(\[[^\]]*\]\??)/).map((part) => (part.startsWith('[') ? part.replace('-', '\\-') : anyCase(part))).join('');
}

function hasSecret(text: string, known: readonly string[]): boolean {
  return known.some((value) => value && text.includes(value)) || text.search(SECRET) !== -1;
}

/** `known` are configured values that must never appear, whatever they look like. */
export function containsSecret(text: string, known: readonly string[] = []): boolean {
  return hasSecret(text, known) || hasSecret(stripInvisibleUnicode(text), known);
}

export function removeSecrets(text: string, known: readonly string[] = []): string {
  const longestFirst = known.filter(Boolean).sort((a, b) => b.length - a.length);
  const cleaned = longestFirst.reduce((rest, value) => rest.replaceAll(value, '[removed]'), stripInvisibleUnicode(text));
  return cleaned.replace(SECRET, '[removed: looked like a password or key]');
}

const HIDDEN = '***TOKEN***';
const GITHUB_TOKEN = new RegExp(
  `${WORD_START}(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})(?![${WORD}])`,
  'gu',
);
const BASIC_HEADER = new RegExp(`${anyCase('authorization')}:[${SPACE}]*${anyCase('basic')}[${SPACE}]+[A-Za-z0-9+/=]+`, 'gu');
const GIT_LOGIN = new RegExp(`x-access-token:[^@${SPACE}/]+`, 'gu');
const ADDRESS_LOGIN = new RegExp(`https://[^@${SPACE}/]+@`, 'gu');

/** Takes GitHub logins out of Git and GitHub output, before it is logged or shown to a model. */
export function sanitizeSensitiveData(text: unknown, env: Record<string, string | undefined>): string {
  let result = text === null || text === undefined ? '' : String(text);
  const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
  if (token) {
    result = result
      .replaceAll(token, HIDDEN)
      .replaceAll(Buffer.from(`x-access-token:${token}`).toString('base64'), HIDDEN);
  }
  const { host } = new URL(env.GITHUB_WEB_URL || 'https://github.com');
  return result
    .replace(GITHUB_TOKEN, HIDDEN)
    .replace(BASIC_HEADER, `AUTHORIZATION: basic ${HIDDEN}`)
    .replace(GIT_LOGIN, `x-access-token:${HIDDEN}`)
    .replace(ADDRESS_LOGIN, (login, at: number, whole: string) =>
      whole.startsWith(host, at + login.length) ? 'https://***@' : login,
    );
}
