import { stripInvisibleUnicode } from '../safety/text-safety.js';
import { strip } from './python-text.js';

/** TeamFlow's own test run for a generated project. The only workflow file TeamFlow writes. */
export const VERIFICATION_WORKFLOW_PATH = '.github/workflows/teamflow-verify.yml';

/** The name some computer opens for this one: other capitals, hidden characters, Windows' short names and endings. */
function openedName(part: string): string {
  const name = stripInvisibleUnicode(part).toLowerCase().replace(/:.*$/s, '').replace(/[ .]+$/, '');
  return name.replace(/^(git|github|env)~\d+$/, '.$1');
}

// A colon names a hidden part of a file on Windows. No project needs one.
const hasOddCharacter = (path: string) => /[\p{Cc}:]/u.test(path) || stripInvisibleUnicode(path) !== path;

/** The path inside the project as Git writes it, or null when it leads outside or into Git's own folder. */
export function safeProjectPath(path: string): string | null {
  const candidate = strip(path).replaceAll('\\', '/');
  if (candidate.startsWith('/') || hasOddCharacter(candidate)) return null;
  const parts = candidate.split('/').filter((part) => part !== '' && part !== '.');
  if (!parts.length || parts.some((part) => part === '..' || openedName(part) === '.git')) return null;
  return parts.join('/');
}

/** Why an agent may not write this safe path, in words for a ticket; null when it may. */
export function whyNotForAgents(path: string): string | null {
  const parts = path.split('/').map(openedName);
  // A workflow runs with the project's secrets, and TeamFlow trusts the result of its own one.
  if (parts[0] === '.github' && parts[1] === 'workflows') return 'agents may not change GitHub workflows';
  if (parts[0] === '.github' && parts.length === 1) return 'the name .github is kept for the folder of GitHub';
  if (/^\.env(?:\.(?!example$|sample$|template$).*)?$/.test(parts.at(-1)!)) return 'files with secrets are not committed';
  return null;
}
