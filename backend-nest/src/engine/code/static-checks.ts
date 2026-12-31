import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import { checkJsBracketBalance } from './brackets.js';
import type { ProjectFile } from './read-answer.js';

const SKIPPED_FOLDERS = new Set(['.git', '__pycache__', 'node_modules', '.next', 'dist', 'build', '.venv', 'venv']);
const SHOWN_ERRORS = 5;
// TypeScript allows comments in these.
const JSON_WITH_COMMENTS = /(?:^|\/)[tj]sconfig[^/]*\.json$/;

export interface StaticCheckResult {
  success: boolean;
  /** For tickets and pull requests; nothing in it can break their layout. */
  output: string;
  filesChecked: number;
  errors: string[];
}

function checkJson({ path, content }: ProjectFile): string | null {
  try {
    JSON.parse(content);
    return null;
  } catch (error) {
    return `JSON ParseError in ${path} - ${(error as Error).message}`;
  }
}

function checkFor({ path }: ProjectFile): ((file: ProjectFile) => string | null) | null {
  if (path.split('/').slice(0, -1).some((folder) => SKIPPED_FOLDERS.has(folder))) return null;
  if (path.endsWith('.json') && !JSON_WITH_COMMENTS.test(path)) return checkJson;
  if (/\.[tj]sx?$/.test(path)) return ({ content }) => checkJsBracketBalance(content, path);
  return null;
}

/** Whether there is a check for this kind of file. */
export const canCheck = (path: string) => checkFor({ path, content: '' }) !== null;

/**
 * Quick checks of the files an agent wrote, before they are committed. They can only find
 * mistakes, never approve code. Python is not checked here: GitHub Actions compiles it.
 */
export function runStaticChecks(files: readonly ProjectFile[]): StaticCheckResult {
  const checks = files.flatMap((file) => {
    const check = checkFor(file);
    return check ? [check(file)] : [];
  });
  const errors = checks.filter((error) => error !== null).map(neutralizeUntrustedMarkdown);
  const output = errors.length
    ? [`Static checks FAILED (${errors.length} error(s) in ${checks.length} files):`]
        .concat(errors.slice(0, SHOWN_ERRORS).map((error) => `- ${error}`))
        .join('\n')
    : `Static checks PASSED (${checks.length} files checked, 0 errors)`;
  return { success: !errors.length, output, filesChecked: checks.length, errors };
}
