const SKIPPED_FOLDERS = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build', '.next']);
const DEEPEST_ROOT = 2;

export interface PlanStep {
  name: string;
  phase: 'install' | 'check';
  /** The folder of the project part, "." for the top. */
  cwd: string;
  toolchain: 'node' | 'python';
  argv: string[];
}

export interface VerificationPlan {
  steps: PlanStep[];
  roots: [cwd: string, toolchain: PlanStep['toolchain']][];
  errors: string[];
}

/** A folder that may hold a package.json or a requirements.txt of its own. */
interface Folder {
  cwd: string;
  has(name: string): boolean;
  /** The files in it and below, seen from this folder. */
  files: string[];
}

const isSkipped = (path: string) => path.split('/').slice(0, -1).some((folder) => SKIPPED_FOLDERS.has(folder));

function foldersOf(paths: Iterable<string>): Folder[] {
  const inside = new Map<string, string[]>([['.', []]]);
  for (const path of paths) {
    if (isSkipped(path)) continue;
    const parts = path.split('/');
    for (let depth = 0; depth <= DEEPEST_ROOT && depth < parts.length; depth++) {
      const cwd = parts.slice(0, depth).join('/') || '.';
      const files = inside.get(cwd) ?? [];
      files.push(parts.slice(depth).join('/'));
      inside.set(cwd, files);
    }
  }
  return [...inside]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([cwd, files]) => {
      const names = new Set(files);
      return { cwd, files, has: (name) => names.has(name) };
    });
}

const inFolder = (cwd: string, name: string) => (cwd === '.' ? name : `${cwd}/${name}`);

/** The files detectPlan needs to read. */
export const packageFiles = (paths: Iterable<string>): string[] =>
  foldersOf(paths).filter((folder) => folder.has('package.json')).map(({ cwd }) => inFolder(cwd, 'package.json'));

function isPlaceholderTest(script: string): boolean {
  const text = script.toLowerCase();
  return text.includes('no test specified') && text.includes('exit 1');
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function parsePackage(text: string | null): Record<string, unknown> | null {
  try {
    const data: unknown = JSON.parse(text ?? '');
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
}

type AddStep = (phase: PlanStep['phase'], argv: string[], shown?: string) => void;

function planNode(folder: Folder, data: Record<string, unknown>, add: AddStep): void {
  const install = folder.has('package-lock.json') ? 'ci' : 'install';
  add('install', ['npm', install, '--ignore-scripts', '--no-audit', '--no-fund'], `npm ${install}`);
  const scripts = isObject(data.scripts) ? data.scripts : {};
  if (scripts.build) add('check', ['npm', 'run', 'build']);
  if (scripts.test && !isPlaceholderTest(String(scripts.test))) add('check', ['npm', 'test']);
  const usesTypeScript = [data.dependencies, data.devDependencies].some((list) => isObject(list) && 'typescript' in list);
  if (folder.has('tsconfig.json') && usesTypeScript && !scripts.build) add('check', ['npx', '--no-install', 'tsc', '--noEmit']);
}

function planPython(folder: Folder, add: AddStep): void {
  const python = '.venv/bin/python';
  add('install', ['python', '-m', 'venv', '.venv']);
  add('install', ['.venv/bin/pip', 'install', ...(folder.has('requirements.txt') ? ['-r', 'requirements.txt'] : ['.'])]);
  add('check', [python, '-m', 'compileall', '-q', '-x', String.raw`[/\\]\.venv`, '.'], `${python} -m compileall -q .`);
  if (folder.files.some((path) => path.startsWith('tests/') || /(?:^|\/)(?:test_[^/]*|[^/]*_test)\.py$/.test(path))) {
    add('check', [python, '-m', 'pytest', '-q']);
  }
}

/**
 * What can be built and tested in a project, from its file names and its package.json files.
 * GitHub finds the same by itself; this tells beforehand whether there is anything to wait for.
 */
export function detectPlan(paths: Iterable<string>, read: (path: string) => string | null): VerificationPlan {
  const plan: VerificationPlan = { steps: [], roots: [], errors: [] };
  for (const folder of foldersOf(paths)) {
    const { cwd } = folder;
    const steps: PlanStep[] = [];
    const adder = (toolchain: PlanStep['toolchain']): AddStep => {
      plan.roots.push([cwd, toolchain]);
      return (phase, argv, shown = argv.join(' ')) =>
        steps.push({ name: cwd === '.' ? shown : `${shown} (${cwd})`, phase, cwd, toolchain, argv });
    };
    if (folder.has('package.json')) {
      const data = parsePackage(read(inFolder(cwd, 'package.json')));
      if (!data) {
        plan.errors.push(`package.json in ${cwd} is not valid JSON`);
        continue;
      }
      planNode(folder, data, adder('node'));
    }
    if (folder.has('requirements.txt') || folder.has('pyproject.toml')) planPython(folder, adder('python'));
    const inPhase = (wanted: PlanStep['phase']) => steps.filter(({ phase }) => phase === wanted);
    plan.steps.push(...inPhase('install'), ...inPhase('check'));
  }
  return plan;
}
