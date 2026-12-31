import { anyCase, SPACE } from '../safety/unicode.js';
import { strip } from './python-text.js';

/** One file as the model wrote it: nothing about it is checked yet. */
export type FileBlock = [path: string, code: string];

type ReadHeader = (line: string, insideCode: boolean) => string | null;

// "FILE: a.py", "### FILE: `a.py`", "**File: a.py**", "Fichier: a.py", anywhere in the line.
const LOOSE_HEADER = new RegExp(
  `(?:${anyCase('file')}|${anyCase('fichier')}):[${SPACE}]*\`?\\*?([^\`${SPACE}#*]+)`,
  'u',
);
const STRICT_HEADER = /^(?:FILE|CODE):([^\n]+)$/iu;

const looseHeader: ReadHeader = (line) => {
  const path = LOOSE_HEADER.exec(line)?.[1];
  return path === undefined ? null : path.replace(/:+$/, '');
};

const strictHeader: ReadHeader = (line, insideCode) => {
  if (insideCode) return null;
  const path = strip(STRICT_HEADER.exec(strip(line))?.[1] ?? '');
  return path ? strip(path.replace(/^`+|`+$/g, '')) : null;
};

const startsCode = (line: string) => line.toUpperCase().includes('CODE:') || strip(line).startsWith('```');

function endsCode(line: string, code: string[]): boolean {
  const mark = strip(line);
  return mark === '---' || (mark === '```' && code.length > 0);
}

function parse(answer: string, readHeader: ReadHeader): FileBlock[] {
  const blocks: FileBlock[] = [];
  let path = '';
  let code: string[] = [];
  let insideCode = false;
  const start = (next: string) => {
    path = next;
    code = [];
    insideCode = false;
  };
  for (const line of answer.split('\n')) {
    const header = readHeader(line, insideCode);
    if (header !== null) {
      if (path && code.length) blocks.push([path, code.join('\n')]);
      start(header);
    } else if (path && !insideCode) {
      insideCode = startsCode(line);
    } else if (path && endsCode(line, code)) {
      blocks.push([path, code.join('\n')]);
      start('');
    } else if (path) {
      code.push(line);
    }
  }
  if (path && code.length) blocks.push([path, code.join('\n')]);
  return blocks;
}

/** For graph runs, whose prompt asks for exactly this form. */
export const parseFileBlocks = (answer: string): FileBlock[] => parse(answer, strictHeader);

/** For chain, mention and custom-agent runs, whose answers are freer. */
export const parseLooseFileBlocks = (answer: string): FileBlock[] => parse(answer, looseHeader);

/** Takes the code fence off a file. */
export function cleanCodeContent(code: string): string {
  const cleaned = strip(code)
    .replaceAll('\r\n', '\n')
    .replace(/^```[a-zA-Z0-9+-]*\n/, '');
  return cleaned.endsWith('```') ? strip(cleaned.slice(0, -3)) : cleaned;
}
