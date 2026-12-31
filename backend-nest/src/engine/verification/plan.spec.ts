import { checkFunctionData } from '../../../test/function-data.js';
import { detectPlan, packageFiles } from './plan.js';
import { VERIFICATION_WORKFLOW } from './workflow-file.js';

type Files = Record<string, unknown>;
const planOf = (files: Files) =>
  detectPlan(Object.keys(files), (path) => (typeof files[path] === 'string' ? files[path] : JSON.stringify(files[path])));
const names = (files: Files, phase = 'check') =>
  planOf(files).steps.filter((step) => step.phase === phase).map(({ name }) => name);

describe('what can be tested in a project', () => {
  checkFunctionData('code', { detect_plan: planOf, verification_workflow: () => VERIFICATION_WORKFLOW });

  it('installs from the lock file when there is one', () => {
    expect(names({ 'package.json': {}, 'package-lock.json': {} }, 'install')).toEqual(['npm ci']);
    expect(names({ 'package.json': {} }, 'install')).toEqual(['npm install']);
  });

  it.each(['echo "Error: no test specified" && exit 1', "echo 'Error: No Test Specified' && EXIT 1"])(
    'does not count the test that npm writes: %s',
    (test) => expect(names({ 'package.json': { scripts: { test } } })).toEqual([]),
  );

  it('checks types only when there is no build', () => {
    const typescript = { typescript: '^5.0.0' };
    expect(names({ 'package.json': { dependencies: typescript }, 'tsconfig.json': '// {}' })).toEqual(['npx --no-install tsc --noEmit']);
    expect(names({ 'package.json': { devDependencies: typescript, scripts: { build: 'webpack' } }, 'tsconfig.json': '{}' })).toEqual(['npm run build']);
    expect(names({ 'package.json': {}, 'tsconfig.json': '{}' })).toEqual([]);
  });

  it('looks two folders deep, and not where packages are installed', () => {
    const files = {
      'frontend/package.json': {}, 'services/auth/requirements.txt': '', 'a/b/c/package.json': {},
      'node_modules/dep/package.json': {}, '.venv/pyproject.toml': '', 'frontend/dist/package.json': {},
    };
    expect(planOf(files).roots).toEqual([['frontend', 'node'], ['services/auth', 'python']]);
    expect(packageFiles(Object.keys(files))).toEqual(['frontend/package.json']);
  });

  it('finds Python tests at any depth', () => {
    const pytest = '.venv/bin/python -m pytest -q';
    expect(names({ 'requirements.txt': '', 'a/b/c/d/x_test.py': '' })).toContain(pytest);
    expect(names({ 'requirements.txt': '', 'venv/test_a.py': '', 'contest.py': '', 'latest_x.py': '' })).not.toContain(pytest);
  });

  it.each(['{invalid', '[]', '"text"', 'null'])('reports a broken package.json: %s', (text) => {
    expect(planOf({ 'package.json': text })).toEqual({ steps: [], roots: [], errors: ['package.json in . is not valid JSON'] });
  });
});

describe("TeamFlow's test run", () => {
  it('may only read the code, holds no secret and runs no install scripts', () => {
    expect(VERIFICATION_WORKFLOW.match(/permissions:[^]*?\n\n/g)).toEqual(['permissions:\n  contents: read\n\n']);
    expect(VERIFICATION_WORKFLOW).not.toContain('secrets.');
    expect(VERIFICATION_WORKFLOW).toContain('npm ci --ignore-scripts');
    expect(VERIFICATION_WORKFLOW).toContain('No build toolchain was detected');
    expect(VERIFICATION_WORKFLOW).toContain(String.raw`-x '[/\\]\.venv'`);
  });
});
