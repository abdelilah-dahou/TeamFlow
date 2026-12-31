import { SPACE } from '../safety/unicode.js';

const BLANK = new RegExp(`[${SPACE}]`, 'u');

export const isBlank = (char: string) => BLANK.test(char);

/** Python's str.strip(): its white space is not the same as JavaScript's trim(). */
export function strip(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isBlank(text[start])) start++;
  while (end > start && isBlank(text[end - 1])) end--;
  return text.slice(start, end);
}

const LINE_END = new RegExp(String.raw`\r\n|[\n\r\v\f\x1C-\x1E\x85\u2028\u2029]`);

/** Python's str.splitlines(). */
export function splitLines(text: string): string[] {
  return text.split(LINE_END);
}
