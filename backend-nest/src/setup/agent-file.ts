import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { containsSecret } from '../engine/safety/secret-scan.js';
import type { ApiAgent } from './teamflow-api.js';
import { SetupError } from './terminal.js';

const AGENT = z.object({
  name: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(120),
  instructions: z.string().trim().min(1).max(8000),
  can_write_code: z.boolean().default(false),
  is_active: z.boolean().default(true),
});
const AGENTS = z.object({ agents: z.array(AGENT).min(1).max(100) });

export type FileAgent = z.infer<typeof AGENT>;

/** Two spellings of a name give one agent, so they count as the same. */
export const sameName = (name: string) => name.trim().toLowerCase();

function insideGit(file: string): boolean {
  for (let folder = dirname(file); ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) return true;
    if (folder === dirname(folder)) return false;
  }
}

/** Instructions can hold private details, so the file must not end up in a repository. */
export function writeAgentFile(path: string, agents: ApiAgent[]): void {
  const file = resolve(path);
  if (insideGit(file)) throw new SetupError('Choose a file outside any Git folder: instructions can hold private details.');
  const kept = agents.map(({ name, title, instructions, can_write_code, is_active }) => ({ name, title, instructions, can_write_code, is_active }));
  try {
    writeFileSync(file, `${JSON.stringify({ agents: kept }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    const exists = (error as { code?: string }).code === 'EEXIST';
    throw new SetupError(exists ? 'This file already exists. Choose another name.' : 'The file could not be written.');
  }
}

export function readAgentFile(path: string): FileAgent[] {
  let content: unknown;
  try {
    content = JSON.parse(readFileSync(resolve(path), 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw new SetupError('The file could not be read as JSON.');
  }
  const { data, error } = AGENTS.safeParse(content);
  if (error) {
    const [{ path: place, message }] = error.issues;
    throw new SetupError(`${place.map((part) => (typeof part === 'number' ? `agent ${part + 1}` : part)).join(', ') || 'The file'}: ${message}`);
  }
  const names = new Set<string>();
  for (const { name, title, instructions } of data.agents) {
    if (names.has(sameName(name))) throw new SetupError(`"${name}" is in the file twice.`);
    names.add(sameName(name));
    if (containsSecret(`${name}\n${title}\n${instructions}`)) {
      throw new SetupError(`"${name}" seems to contain a password or key. Remove it from the file first. Nothing was imported.`);
    }
  }
  return data.agents;
}
