import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Checks ported functions against the answers of the Python functions they replace.
 * How to use it: parity/functions/README.md.
 */
const PARITY = new URL('../../parity/', import.meta.url);
const LONG_OUTPUT = 4000;
const TOLERANCE = 1e-9;

interface Case {
  name: string;
  args: unknown[];
  result?: unknown;
  error?: string;
}
export interface FunctionData {
  functions: Record<string, { step: number; about: string; cases: Case[] }>;
}
export interface Approval {
  case: string;
  path: string;
  new?: unknown;
  reason: string;
}
interface Difference {
  path: string;
  reference: unknown;
  actual: unknown;
}
interface Compare {
  differences(reference: unknown, actual: unknown, path?: string, tolerance?: number): Difference[];
  covers(approval: Approval, name: string, difference: Difference): boolean;
  show(list: Difference[]): string;
}

const read = <T>(path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(path, PARITY)), 'utf8')) as T;
// A variable, so TypeScript does not look for types in a folder outside this package.
const compareModule = new URL('lib/compare.mjs', PARITY).href;

type Entry = Record<string, any>;
const isEntry = (value: unknown): value is Entry =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Writes out the short forms used for long or secret-looking input. */
export function unpackInput(value: unknown): any {
  if (Array.isArray(value)) return value.map(unpackInput);
  if (!isEntry(value)) return value;
  if ('$repeat' in value) return String(value.$repeat[0]).repeat(value.$repeat[1]);
  if ('$join' in value) return value.$join.map(unpackInput).join('');
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpackInput(item)]));
}

function packText(text: string) {
  // Counted as Python does: an emoji is one character, not two.
  const characters = Array.from(text);
  if (characters.length <= LONG_OUTPUT) return text;
  return {
    $sha256: createHash('sha256').update(text, 'utf8').digest('hex'),
    length: characters.length,
    start: characters.slice(0, 200).join(''),
    end: characters.slice(-200).join(''),
  };
}

/** Brings an answer into the form the data files use. undefined counts as null, a Set as a sorted list. */
export function packOutput(value: unknown): unknown {
  if (value === undefined) return null;
  if (typeof value === 'string') return packText(value);
  if (value instanceof Uint8Array) return packText(Buffer.from(value).toString('utf8'));
  if (value instanceof Set) return [...value].sort();
  if (Array.isArray(value)) {
    if (value.length > 100 && value.every((item) => typeof item === 'number')) {
      const filled = value.flatMap((item, index) => (item ? [[String(index), item]] : []));
      return { $sparse: Object.fromEntries(filled), length: value.length };
    }
    return value.map(packOutput);
  }
  if (isEntry(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, packOutput(item)]));
  return value;
}

type Ported = (...args: any[]) => unknown;

async function answer(ported: Ported, args: unknown[]) {
  try {
    return { result: packOutput(await ported(...args)) };
  } catch (error) {
    return { error: (error as Error).message };
  }
}

/** The differences nobody approved, as text; empty when all is well. Notes which approvals were needed. */
export async function compareCase(
  item: Case,
  ported: Ported,
  options: { name: string; approved: Approval[]; used: Set<Approval> },
): Promise<string> {
  const compare = (await import(compareModule)) as Compare;
  const args = item.args.map(unpackInput);
  const same = isEntry(item.result) && item.result.$same === true;
  const expected = 'error' in item ? { error: item.error } : { result: same ? packOutput(args[0]) : item.result };
  const actual = await answer(ported, args);
  const open = compare.differences(expected, actual, '$', TOLERANCE).filter((difference) => {
    const approval = options.approved.find((entry) => compare.covers(entry, options.name, difference));
    if (!approval) return true;
    options.used.add(approval);
    return 'new' in approval && compare.differences(approval.new, difference.actual, '$', TOLERANCE).length > 0;
  });
  return compare.show(open);
}

/**
 * Makes one test per function: `ported` maps the Python name to the new function.
 * Functions left out are listed by `node parity/functions/run.mjs` until some spec checks them.
 */
export function checkFunctionData(group: string, ported: Record<string, Ported>): void {
  const data = read<FunctionData>(`functions/data/${group}.json`);
  const approvals = read<Approval[]>('functions/approved.json');
  for (const [name, run] of Object.entries(ported)) {
    it(`function data: ${group}/${name}`, async () => {
      const entry = data.functions[name];
      if (!entry) throw new Error(`${group}.json has no function "${name}". It has: ${Object.keys(data.functions).join(', ')}`);
      const approved = approvals.filter((item) => item.case.startsWith(`${group}/${name}/`));
      const used = new Set<Approval>();
      const problems: string[] = [];
      for (const item of entry.cases) {
        const found = await compareCase(item, run, { name: `${group}/${name}/${item.name}`, approved, used });
        if (found) problems.push(`${item.name}\n${found}`);
      }
      for (const item of approved.filter((one) => !used.has(one))) {
        problems.push(`Approved difference no longer happens, remove it: ${item.case} ${item.path}`);
      }
      if (problems.length) throw new Error(`${problems.length} of ${entry.cases.length} cases differ:\n\n${problems.join('\n\n')}`);
    });
  }
}
