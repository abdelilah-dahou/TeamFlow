import { stripInvisibleUnicode } from '../safety/text-safety.js';
import { strip } from './python-text.js';

/** TeamFlow's own test run for a generated project. The only workflow file TeamFlow writes. */
export const VERIFICATION_WORKFLOW_PATH = '.github/workflows/teamflow-verify.yml';

/** Every name some computer opens as ".git": other capitals, hidden characters, Windows' short name and endings. */
function isGitFolder(part: string): boolean {
  const name = stripInvisibleUnicode(part).toLowerCase().replace(/(?::.*|[ .]+)$/, '');
  return name === '.git' || name === 'git~1';
}

/** The path inside the project as Git writes it, or null when it leads outside or into Git's own folder. */
export function safeProjectPath(path: string): string | null {
  const candidate = strip(path).replaceAll('\\', '/');
  if (candidate.startsWith('/') || /^[A-Za-z]:/.test(candidate) || /\p{Cc}/u.test(candidate)) return null;
  const parts = candidate.split('/').filter((part) => part !== '' && part !== '.');
  if (!parts.length || parts.some((part) => part === '..' || isGitFolder(part))) return null;
  return parts.join('/');
}

/** Why an agent may not write this safe path, in words for a ticket; null when it may. */
export function whyNotForAgents(path: string): string | null {
  const parts = path.toLowerCase().split('/');
  // A workflow runs with the project's secrets, and TeamFlow trusts the result of its own one.
  if (parts[0] === '.github' && parts[1] === 'workflows') return 'agents may not change GitHub workflows';
  if (/^\.env(?:\.(?!example$|sample$|template$).*)?$/.test(parts.at(-1)!)) return 'files with secrets are not committed';
  return null;
}
