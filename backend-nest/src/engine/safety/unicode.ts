/**
 * Python's character classes, for use inside [...] with the `u` flag. JavaScript's own \w, \d
 * and \b only know ASCII, so an accented word would be cut in two.
 */
export const WORD = String.raw`\p{L}\p{N}_`;
export const DIGIT = String.raw`\p{Nd}`;
export const SPACE = String.raw`\t-\r\x1C-\x20\x85\xA0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000`;
/** \b before a word, and \b after one. */
export const WORD_START = `(?<![${WORD}])`;
export const WORD_END = `(?![${WORD}])`;

const LOOKALIKES: Record<string, string> = { i: '\u0130\u0131', s: '\u017F', k: '\u212A' };

/** Any capitals, inside a pattern that is otherwise case-sensitive. Plain letters only. */
export function anyCase(text: string): string {
  return text.replace(/[a-z]/g, (letter) => `[${letter}${letter.toUpperCase()}${LOOKALIKES[letter] ?? ''}]`);
}
