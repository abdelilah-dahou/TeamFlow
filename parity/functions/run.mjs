// Function data: the answers of the Python functions, and whether the ported ones give the same.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { differences, readJson, show } from '../lib/compare.mjs';
import { backendImage } from '../lib/images.mjs';
import { finish, options } from '../lib/options.mjs';
import { ROOT, npm, run } from '../lib/shell.mjs';

const HELP = `node parity/functions/run.mjs               check every ported function that has a spec
  --step 4      the same, and fail when a function of step 4 has no spec yet
  --reference   run the Python functions again and compare them with parity/functions/data
  --record      run the Python functions again and overwrite parity/functions/data
  --plant       with --reference: change one Python function on purpose; must fail`;

const DATA = join(ROOT, 'parity/functions/data');
const NEST = join(ROOT, 'backend-nest');

function exportTo(folder, plant) {
  const mount = (from, to, mode = '') => ['-v', `${join(ROOT, from)}:${to}${mode}`];
  const result = run('docker', [
    'run', '--rm', '--network', 'none', '--user', '0',
    ...mount('backend', '/repo/backend', ':ro'), ...mount('parity', '/repo/parity', ':ro'), '-v', `${folder}:/out`,
    '-e', 'PYTHONDONTWRITEBYTECODE=1', ...(plant ? ['-e', 'PARITY_PLANT=1'] : []),
    '--entrypoint', 'python', backendImage(), '/repo/parity/functions/python/export.py', '/out',
  ]);
  console.log(result.stdout.trim());
}

function compareWithPython(plant) {
  const folder = mkdtempSync(join(tmpdir(), 'teamflow-function-data-'));
  try {
    exportTo(folder, plant);
    const names = new Set([...readdirSync(DATA), ...readdirSync(folder)]);
    const problems = [];
    for (const name of names) {
      const [saved, fresh] = [DATA, folder].map((from) => {
        try { return JSON.parse(readFileSync(join(from, name), 'utf8')); } catch { return null; }
      });
      const found = differences(saved, fresh);
      if (found.length) problems.push(`${name}: Python now answers something else.\n${show(found)}`);
    }
    finish(problems, `the Python functions give the saved answers (${names.size} files).`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Runs the specs that use checkFunctionData and returns "group/function" for each test, with its outcome. */
function runSpecs() {
  const specs = readdirSync(join(NEST, 'src'), { recursive: true })
    .map((name) => `src/${name.replaceAll('\\', '/')}`)
    .filter((name) => name.endsWith('.spec.ts') && readFileSync(join(NEST, name), 'utf8').includes('checkFunctionData('));
  if (!specs.length) return new Map();
  const folder = mkdtempSync(join(tmpdir(), 'teamflow-specs-'));
  const report = join(folder, 'report.json');
  try {
    const result = npm(['exec', '--', 'vitest', 'run', '--reporter=json', `--outputFile=${report}`, ...specs], { cwd: NEST, allowFailure: true });
    const { testResults } = readReport(report, result);
    for (const file of testResults) {
      if (file.status === 'failed' && !file.assertionResults.length) throw new Error(`${file.name}\n${file.message}`);
    }
    return new Map(testResults.flatMap((file) => file.assertionResults).flatMap((test) => {
      const name = /function data: (\S+)/.exec(test.title)?.[1];
      return name ? [[name, test]] : [];
    }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function readReport(path, result) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Error(`The specs did not run:\n${result.stdout}\n${result.stderr}`);
  }
}

function checkPorted(step) {
  const tests = runSpecs();
  const problems = [];
  const missing = [];
  for (const file of readdirSync(DATA)) {
    const data = readJson(join(DATA, file));
    for (const [name, entry] of Object.entries(data.functions)) {
      const key = `${data.group}/${name}`;
      const test = tests.get(key);
      if (test?.status === 'passed') console.log(`equal            ${key} (${entry.cases.length} cases)`);
      else if (test) problems.push(`${key}: ${test.failureMessages.join('\n')}`);
      else if (String(entry.step) === step) problems.push(`${key}: step ${step} has no spec that checks it.`);
      else missing.push(`step ${String(entry.step).padStart(2)}, no spec  ${key}`);
    }
  }
  for (const entry of readJson(new URL('./approved.json', import.meta.url))) {
    if (!entry.reason?.trim()) problems.push(`Approved difference without a reason: ${entry.case}`);
  }
  console.log(missing.sort().join('\n'));
  finish(problems, `${tests.size} ported function(s) equal, ${missing.length} without a spec.`);
}

const chosen = options({ step: 'text', reference: 'flag', record: 'flag', plant: 'flag', help: 'flag' }, HELP);
if (chosen.help) console.log(HELP);
else if (chosen.record) exportTo(DATA, false);
else if (chosen.reference) compareWithPython(chosen.plant);
else checkPorted(chosen.step);
