import { readFileSync } from 'node:fs';

const MISSING = '<missing>';
const isObject = (value) => value !== null && typeof value === 'object';

/** Every place where two JSON values differ, as { path, reference, actual }. */
export function differences(reference, actual, path = '$', tolerance = 0) {
  if (isObject(reference) && isObject(actual) && Array.isArray(reference) === Array.isArray(actual)) {
    const keys = new Set([...Object.keys(reference), ...Object.keys(actual)]);
    return [...keys].flatMap((key) =>
      differences(
        key in reference ? reference[key] : MISSING,
        key in actual ? actual[key] : MISSING,
        Array.isArray(reference) ? `${path}[${key}]` : `${path}.${key}`,
        tolerance,
      ),
    );
  }
  const close = typeof reference === 'number' && Math.abs(reference - actual) <= tolerance;
  return close || Object.is(reference, actual) ? [] : [{ path, reference, actual }];
}

/** "*" stands for anything. */
const pattern = (text) => new RegExp(`^${text.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
const same = (a, b) => differences(a, b).length === 0;

/** An approval may cover a whole subtree: "$" is the whole result. */
export function covers(approval, name, difference) {
  if (!pattern(approval.case).test(name)) return false;
  if (!pattern(approval.path).test(difference.path) && !pattern(`${approval.path}*`).test(difference.path)) return false;
  return true;
}

/**
 * Compares all results. Returns the problems, as text:
 *  - a difference nobody approved, or a value other than the approved one
 *  - an approval that no longer matches anything
 *  - a result listed as pending that now matches
 *
 * pending is { step: [name, { "name": ..., "after": other name }] }. A plain name must still answer "not available".
 * With "after", the feature works but shows data that `after` creates, so it may differ until `after` works.
 */
export function judge({ recorded, actual, approved, pending = {}, notPorted = () => false }) {
  const problems = [];
  const used = new Set();
  const waiting = new Map(Object.entries(pending).flatMap(([step, entries]) =>
    entries.map((entry) => (typeof entry === 'string' ? [entry, { step }] : [entry.name, { step, after: entry.after }]))));
  const stillWaiting = new Set(waiting.keys());
  for (const name of new Set([...Object.keys(recorded), ...Object.keys(actual)])) {
    if (!(name in recorded)) { problems.push(`${name}: not in the recording. Record the reference again.`); continue; }
    if (!(name in actual)) { problems.push(`${name}: in the recording, but it was not run.`); continue; }
    const found = differences(recorded[name], actual[name]);
    if (waiting.has(name)) {
      const { step, after } = waiting.get(name);
      const mayDiffer = after ? stillWaiting.has(after) && notPorted(actual[after]) : notPorted(actual[name]);
      if (!found.length) problems.push(`${name}: now equal. Remove it from step ${step} in pending.json.`);
      else if (after && !mayDiffer) problems.push(`${name}: "${after}" works now, so this must be equal too:\n${show(found)}`);
      else if (!mayDiffer) problems.push(`${name}: listed as pending, but it no longer answers "not available". Finish it, or fix it:\n${show(found)}`);
      waiting.delete(name);
      continue;
    }
    // A route that is gone on purpose has an approval for its whole answer.
    const dropped = approved.some((entry) => entry.path === '$' && 'new' in entry && covers(entry, name, { path: '$' }));
    if (notPorted(actual[name]) && !notPorted(recorded[name]) && !dropped) {
      problems.push(`${name}: not available in this version, and not in pending.json.`);
      continue;
    }
    const wrong = [];
    const open = found.filter((difference) => {
      const approval = approved.find((entry) => covers(entry, name, difference));
      if (!approval) return true;
      used.add(approval);
      if (!('new' in approval)) return false;
      const value = approval.path.includes('*') ? difference.actual : at(actual[name], approval.path);
      if (same(approval.new, value)) return false;
      wrong.push(`  approved for ${approval.path}: ${short(approval.new)}\n  but it is now: ${short(value)}`);
      return true;
    });
    if (open.length) problems.push(`${name}:\n${wrong.length ? [...new Set(wrong)].join('\n') : show(open)}`);
  }
  for (const [name, { step }] of waiting) problems.push(`${name}: in pending.json (step ${step}) but unknown. Check the name.`);
  for (const entry of approved) {
    if (!entry.reason?.trim()) problems.push(`Approved difference without a reason: ${entry.case} ${entry.path}`);
    if (!used.has(entry)) problems.push(`Approved difference no longer happens, remove it: ${entry.case} ${entry.path}`);
  }
  return problems;
}

function at(value, path) {
  return path.slice(1).split(/[.[\]]+/).filter(Boolean).reduce((part, key) => part?.[key] ?? MISSING, value);
}

const short = (value) => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 400 ? `${text.slice(0, 400)}... (${text.length} characters)` : text;
};

/** Long texts are shown from the first character that differs. */
export function show(list) {
  return list.slice(0, 12).map(({ path, reference, actual }) => {
    if (typeof reference === 'string' && typeof actual === 'string' && Math.max(reference.length, actual.length) > 120) {
      let i = 0;
      while (reference[i] === actual[i]) i += 1;
      const cut = (text) => JSON.stringify(text.slice(Math.max(0, i - 40), i + 120));
      return `  ${path}, from character ${i}\n    reference: ...${cut(reference)}\n    now:       ...${cut(actual)}`;
    }
    return `  ${path}\n    reference: ${short(reference)}\n    now:       ${short(actual)}`;
  }).concat(list.length > 12 ? [`  ... and ${list.length - 12} more`] : []).join('\n');
}

export const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
