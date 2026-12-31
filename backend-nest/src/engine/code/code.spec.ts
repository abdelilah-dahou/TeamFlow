import { checkFunctionData } from '../../../test/function-data.js';
import { checkJsBracketBalance } from './brackets.js';
import { cleanCodeContent, parseFileBlocks, parseLooseFileBlocks } from './parse-answer.js';
import { filesToWrite, ticketBranch, ticketCommitMessage } from './read-answer.js';
import { safeProjectPath, VERIFICATION_WORKFLOW_PATH, whyNotForAgents } from './safe-path.js';
import { runStaticChecks } from './static-checks.js';

function written(answer: string, title: string) {
  const { files } = filesToWrite(parseLooseFileBlocks(answer));
  if (!files.length) return { written: [], files: {} };
  return {
    branch: ticketBranch({ id: 7, title }),
    commit_message: ticketCommitMessage({ id: 7, title }, 'backend', true),
    written: files.map(({ path }) => path),
    files: Object.fromEntries(files.map(({ path, content }) => [path, content])),
  };
}

describe('code from an answer', () => {
  checkFunctionData('code', {
    parse_file_blocks: parseFileBlocks,
    apply_code_changes: written,
    clean_code_content: cleanCodeContent,
    safe_workspace_path: safeProjectPath,
    check_js_bracket_balance: checkJsBracketBalance,
  });

  it.each([
    '.git :x/config', '.git.:x/config', 'a/.git. ./config', 'src/a.ts:notes', 'src/a\u200Bb.ts', 'src/\u202Ecod.ts',
    '.git', '.GIT/config', '.git./config', '.git /config', 'a/.gi\u200Bt/config', 'git~1/config', '.git::$INDEX_ALLOCATION/config',
    'src/a\0.py', 'src/a\nb.py', '\\\\server\\share', '..\\a', '/', './..',
  ])('refuses the path %j', (path) => {
    expect(safeProjectPath(path)).toBeNull();
  });

  it.each(['.gitignore', '.github/CODEOWNERS', 'src/git/a.ts', '...', '.env.example', 'environment.py'])('accepts %s', (path) => {
    expect(safeProjectPath(path)).toBe(path);
    expect(whyNotForAgents(path)).toBeNull();
  });

  it.each([
    VERIFICATION_WORKFLOW_PATH, '.github/workflows/deploy.yml', '.GitHub/Workflows/x.yml', '.env', 'web/.env.local',
    '.github', '.GitHub', '.github./workflows /x.yml', 'github~1/workflows/x.yml', '.env .', 'web/.env.local.',
  ])(
    'does not let an agent write %s',
    (path) => {
      expect(filesToWrite([[path, 'x'], ['a.py', 'x']])).toEqual({
        files: [{ path: 'a.py', content: 'x' }],
        refused: [{ path, reason: expect.any(String) }],
      });
    },
  );

  it.each(['.github/workflows\u200B/x.yml', '.git\u200Bhub/workflows/x.yml', '.github/workflows:x/y.yml', '.env::$DATA'])(
    'gives a reason for %j even when the path was not checked before',
    (path) => expect(whyNotForAgents(path)).toEqual(expect.any(String)),
  );

  it('says in the commit when the checks found something', () => {
    expect(ticketCommitMessage({ id: 7, title: 'Login' }, 'qa', false)).toBe('wip(qa): Login [ticket #7] (build warnings)');
  });

  it.each([
    ["words", 'a / b; '.repeat(1400)],
    ["patterns that never end", ',/['.repeat(3300)],
    ["quotes that never end", "\\'".repeat(4900)],
    ["generated code", `${' '.repeat(100_000)}${'a / b; '.repeat(20_000)}(`],
  ])('reads a very long line in reasonable time: %s', (_name, line) => {
    const start = Date.now();
    checkJsBracketBalance(line, 'a.js');
    expect(Date.now() - start).toBeLessThan(5000);
  });
});

describe('static checks', () => {
  it('accepts comments in a TypeScript configuration, and brackets in a pattern', () => {
    const files = [
      { path: 'web/tsconfig.json', content: '// With comments\n{ "compilerOptions": {} }' },
      { path: 'src/Component.tsx', content: 'const r = /[{(]/;\nexport const Comp = () => <div>{r.source}</div>;\n' },
    ];
    expect(runStaticChecks(files)).toEqual({
      success: true, filesChecked: 1, errors: [], output: 'Static checks PASSED (1 files checked, 0 errors)',
    });
  });

  it('reports broken files, without counting what it cannot check', () => {
    const files = [
      { path: 'package.json', content: '```{' },
      { path: 'a.ts', content: 'a(' },
      { path: 'node_modules/x/a.js', content: '(' },
      { path: 'broken.py', content: 'def x(:' },
    ];
    const result = runStaticChecks(files);
    expect(result).toMatchObject({ success: false, filesChecked: 2 });
    expect(result.output).toContain("- Unclosed bracket '(' opened at a.ts:1");
    expect(result.output).toMatch(/^Static checks FAILED \(2 error\(s\) in 2 files\):\n- JSON ParseError in package\.json/);
    expect(result.output).not.toContain('```');
  });
});
