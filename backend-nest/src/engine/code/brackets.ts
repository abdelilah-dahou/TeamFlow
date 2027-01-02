import { isBlank, splitLines } from './python-text.js';

const OPENS: Record<string, string> = { ')': '(', '}': '{', ']': '[' };
const BEFORE_PATTERN = new Set('(,=:[!&|?{};+-*%~^');
const WORD_BEFORE_PATTERN = /(?:return|typeof|case|do|else|in|of)$/;

// Longer lines are generated code, and reading them could take minutes.
const LONGEST_LINE = 10_000;

/** Where the pattern starting at this slash ends, or null when the slash is a division. */
function patternEnd(line: string, start: number): number | null {
  let end = start;
  while (end > 0 && isBlank(line[end - 1])) end--;
  const mayFollow = end === 0 || BEFORE_PATTERN.has(line[end - 1]) || WORD_BEFORE_PATTERN.test(line.slice(Math.max(0, end - 6), end));
  if (!mayFollow) return null;
  let inClass = false;
  for (let i = start + 1; i < line.length; i++) {
    const char = line[i];
    if (char === '\\') i++;
    else if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) return i + 1;
  }
  return null;
}

class Unbalanced extends Error {}

class BracketScan {
  private readonly open: { char: string; line: number }[] = [];
  private inTemplate = false;
  private inComment = false;

  constructor(private readonly path: string) {}

  /** Quotes cannot span lines. One that is never closed was plain text, as in <p>Don't</p>: read on after it. */
  readLine(text: string, line: number): void {
    const plain = new Set<number>();
    let quote: { char: string; at: number } | null = null;
    let escaped = false;
    for (let i = 0; i < text.length || quote; ) {
      if (i >= text.length) {
        plain.add(quote!.at);
        i = quote!.at + 1;
        quote = null;
        escaped = false;
        continue;
      }
      const char = text[i];
      if (escaped) escaped = false;
      else if (quote || this.inTemplate) {
        escaped = char === '\\';
        if (char === quote?.char) quote = null;
        else if (!quote && char === '`') this.inTemplate = false;
      } else if (!this.inComment && (char === "'" || char === '"')) {
        if (!plain.has(i)) quote = { char, at: i };
      } else {
        i = this.readCode(text, i, line);
        continue;
      }
      i++;
    }
  }

  finish(): void {
    const last = this.open.at(-1);
    if (last) throw new Unbalanced(`Unclosed bracket '${last.char}' opened at ${this.path}:${last.line}`);
  }

  /** Returns where to read on. */
  private readCode(text: string, i: number, line: number): number {
    const char = text[i];
    if (this.inComment) {
      if (!text.startsWith('*/', i)) return i + 1;
      this.inComment = false;
      return i + 2;
    }
    if (char === '/') return this.readSlash(text, i);
    if (char === '`') this.inTemplate = true;
    else if ('({['.includes(char)) this.open.push({ char, line });
    else if (char in OPENS) this.close(char, line);
    return i + 1;
  }

  private readSlash(text: string, i: number): number {
    if (text[i + 1] === '/') return text.length;
    if (text[i + 1] !== '*') return patternEnd(text, i) ?? i + 1;
    this.inComment = true;
    return i + 2;
  }

  private close(char: string, line: number): void {
    const last = this.open.pop();
    if (!last) throw new Unbalanced(`Unmatched closing '${char}' in ${this.path}:${line}`);
    if (last.char !== OPENS[char]) {
      throw new Unbalanced(`Mismatched bracket '${last.char}' (line ${last.line}) closed by '${char}' in ${this.path}:${line}`);
    }
  }
}

/** Whether the brackets of a JavaScript or TypeScript file match: the problem, or null. Not a compiler. */
export function checkJsBracketBalance(content: string, path: string): string | null {
  const lines = splitLines(content);
  if (lines.some((text) => text.length > LONGEST_LINE)) return null;
  const scan = new BracketScan(path);
  try {
    lines.forEach((text, index) => scan.readLine(text, index + 1));
    scan.finish();
    return null;
  } catch (error) {
    if (error instanceof Unbalanced) return error.message;
    throw error;
  }
}
