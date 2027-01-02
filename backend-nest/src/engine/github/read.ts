import { createHash } from 'node:crypto';
import { GitHubError } from './errors.js';
import type { Repository } from './repository.js';

export interface TreeEntry {
  /** 100644 file, 100755 program, 120000 symbolic link, 160000 another repository. */
  mode: string;
  sha: string;
}

/** The files of one commit. Read once and used for the whole step, so all of it comes from the same moment. */
export interface Tree {
  sha: string;
  files: Map<string, TreeEntry>;
}

/** The id Git gives a file with this text. */
export const fileId = (content: string) =>
  createHash('sha1').update(`blob ${Buffer.byteLength(content)}\0${content}`).digest('hex');

/** The latest commit of a branch, or null when there is no such branch. */
export async function branchHead(repository: Repository, branch: string): Promise<string | null> {
  try {
    const { data } = await repository.client.git.getRef({ ...repository.at, ref: `heads/${branch}` });
    return data.object.sha;
  } catch (error) {
    // 409: a repository without any commit.
    if (error instanceof GitHubError && (error.status === 404 || error.status === 409)) return null;
    throw error;
  }
}

export async function readTree(repository: Repository, commit: string): Promise<Tree> {
  const { client, at } = repository;
  const { data } = await client.git.getCommit({ ...at, commit_sha: commit });
  const { data: tree } = await client.git.getTree({ ...at, tree_sha: data.tree.sha, recursive: 'true' });
  // Half a list would hide symbolic links and existing files.
  if (tree.truncated) throw new GitHubError('refused', `${repository.fullName} has too many files for an agent to work in.`);
  const files = tree.tree.filter(({ type }) => type !== 'tree').map(({ path, mode, sha }) => [path, { mode, sha }] as const);
  return { sha: data.tree.sha, files: new Map(files) };
}

/** The text of a file, or null when it is not there or is a link to something else. */
export async function readFile(repository: Repository, tree: Tree, path: string): Promise<string | null> {
  const entry = tree.files.get(path);
  if (!entry?.mode.startsWith('100')) return null;
  const { data } = await repository.client.git.getBlob({ ...repository.at, file_sha: entry.sha });
  return Buffer.from(data.content, 'base64').toString('utf8');
}
