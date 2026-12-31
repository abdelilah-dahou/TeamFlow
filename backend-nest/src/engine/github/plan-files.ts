import createIgnore from 'ignore';
import type { ProjectFile, RefusedFile } from '../code/read-answer.js';
import { safeProjectPath, VERIFICATION_WORKFLOW_PATH, whyNotForAgents } from '../code/safe-path.js';
import { readFile, type Tree } from './read.js';
import type { Repository } from './repository.js';

export interface PlannedFile extends ProjectFile {
  mode: '100644' | '100755';
}

/** "a/b/c.ts" gives "a" and "a/b". */
const foldersOf = (path: string) =>
  path.split('/').slice(0, -1).map((_, index, parts) => parts.slice(0, index + 1).join('/'));

/** What .gitignore leaves out, `git add` never committed. GitHub's API would, so it is checked here. */
async function ignoredFiles(repository: Repository, tree: Tree, files: readonly ProjectFile[]) {
  const written = new Map(files.map(({ path, content }) => [path, content]));
  const folders = new Set(files.flatMap(({ path }) => ['', ...foldersOf(path)]));
  const rules: { prefix: string; matcher: ReturnType<typeof createIgnore> }[] = [];
  for (const folder of folders) {
    const prefix = folder && `${folder}/`;
    const text = written.get(`${prefix}.gitignore`) ?? (await readFile(repository, tree, `${prefix}.gitignore`));
    if (text) rules.push({ prefix, matcher: createIgnore().add(text) });
  }
  // The rules nearest to the file decide, as in Git.
  rules.sort((a, b) => b.prefix.length - a.prefix.length);
  return (path: string) => {
    for (const { prefix, matcher } of rules) {
      if (!path.startsWith(prefix)) continue;
      const { ignored, unignored } = matcher.test(path.slice(prefix.length));
      if (ignored || unignored) return ignored;
    }
    return false;
  };
}

/** Why the file cannot be put in this place of the project; null when it can. */
function whyNotHere(path: string, tree: Tree, folders: ReadonlySet<string>, files: ReadonlySet<string>): string | null {
  const mode = tree.files.get(path)?.mode;
  if (mode && !mode.startsWith('100')) return 'it is a symbolic link or another repository';
  if (folders.has(path)) return 'a folder has this name';
  for (const folder of foldersOf(path)) {
    const inTheWay = tree.files.get(folder)?.mode;
    if (inTheWay && !inTheWay.startsWith('100')) return `${folder} is a symbolic link or another repository`;
    if (inTheWay || files.has(folder)) return `${folder} is a file, not a folder`;
  }
  return null;
}

/** Which of an agent's files can be committed on top of a commit. The paths are checked again: this is the last gate. */
export async function planFiles(
  repository: Repository,
  tree: Tree,
  wanted: readonly ProjectFile[],
): Promise<{ files: PlannedFile[]; refused: RefusedFile[] }> {
  const isIgnored = await ignoredFiles(repository, tree, wanted);
  const paths = new Set(wanted.map(({ path }) => path));
  const folders = new Set([...tree.files.keys(), ...paths].flatMap(foldersOf));
  const files: PlannedFile[] = [];
  const refused: RefusedFile[] = [];
  for (const { path, content } of wanted) {
    const existing = tree.files.get(path);
    const reason =
      (safeProjectPath(path) === path ? null : 'the path is outside the project') ??
      whyNotForAgents(path) ??
      whyNotHere(path, tree, folders, paths) ??
      (!existing && isIgnored(path) ? '.gitignore leaves it out' : null);
    if (reason) refused.push({ path, reason });
    else files.push({ path, content, mode: existing?.mode === '100755' ? '100755' : '100644' });
  }
  return { files, refused };
}

/** TeamFlow's own test run, for a project that has none. One that people changed stays as it is. */
export function verificationFile(tree: Tree, content: string | undefined): PlannedFile[] {
  const path = VERIFICATION_WORKFLOW_PATH;
  const blocked = tree.files.has(path) || foldersOf(path).some((folder) => tree.files.has(folder));
  return content === undefined || blocked ? [] : [{ path, content, mode: '100644' }];
}
