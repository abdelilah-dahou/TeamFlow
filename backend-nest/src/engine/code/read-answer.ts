import { cleanCodeContent, type FileBlock } from './parse-answer.js';
import { safeProjectPath, whyNotForAgents } from './safe-path.js';

export interface ProjectFile {
  path: string;
  content: string;
}

export interface RefusedFile {
  path: string;
  /** In words for a ticket. */
  reason: string;
}

/** The files an agent may commit, each once with its last content, and those it may not. */
export function filesToWrite(blocks: readonly FileBlock[]): { files: ProjectFile[]; refused: RefusedFile[] } {
  const files = new Map<string, string>();
  const refused: RefusedFile[] = [];
  for (const [written, code] of blocks) {
    const path = safeProjectPath(written);
    const reason = path === null ? 'the path is outside the project' : whyNotForAgents(path);
    if (path === null || reason) refused.push({ path: written, reason: reason! });
    else files.set(path, cleanCodeContent(code));
  }
  return { files: Array.from(files, ([path, content]) => ({ path, content })), refused };
}

/** The branch and commit of a ticket whose code comes from a chain, mention or custom-agent run. */
export function ticketBranch(ticket: { id: number; title: string }): string {
  const words = ticket.title.toLowerCase().replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `feat/ticket-${ticket.id}-${words.slice(0, 28)}`;
}

export function ticketCommitMessage(ticket: { id: number; title: string }, role: string, checksPassed: boolean): string {
  const text = `(${role}): ${ticket.title} [ticket #${ticket.id}]`;
  return checksPassed ? `feat${text}` : `wip${text} (build warnings)`;
}
