import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withoutMarkerNumbers } from '../safety/quote.js';
import { errorText } from '../safety/log-error.js';
import type { ModelPrompt } from './types.js';

/** The file name of a saved answer, without .txt. Python made the existing files with this rule: never change it. Random markers do not count. */
export function savedAnswerDigest({ system, user }: ModelPrompt): string {
  return createHash('sha256').update(withoutMarkerNumbers(`${system}\n---\n${user}`), 'utf8').digest('hex');
}

/** Null when this question has no saved answer. */
export async function readSavedAnswer(folder: string, digest: string): Promise<string | null> {
  try {
    // Files made or checked out on Windows may have \r\n; Python read those as \n too.
    return (await readFile(join(folder, `${digest}.txt`), 'utf8')).replace(/\r\n?/g, '\n');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Keeps a live answer to replay later. A full disk must not cost a second, paid call. */
export async function recordAnswer(folder: string, prompt: ModelPrompt, text: string): Promise<void> {
  try {
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, `${savedAnswerDigest(prompt)}.txt`), text, 'utf8');
  } catch (error) {
    console.warn(`The model's answer could not be recorded: ${errorText(error)}`);
  }
}
