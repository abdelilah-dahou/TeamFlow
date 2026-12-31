import { listRepr } from '../code/python-repr.js';
import type { ModelPrompt } from '../model/types.js';

export type DeveloperRole = 'backend' | 'frontend';
interface Ticket {
  id: number;
  title: string;
  description: string;
}

const TASK: Record<DeveloperRole, string> = {
  backend: 'Generate required backend code.',
  frontend: 'Generate the frontend files for the ticket.',
};

/** Word for word as before: a changed prompt gives other answers. */
export function developerPrompt(role: DeveloperRole, { id, title, description }: Ticket, context: readonly string[]): ModelPrompt {
  return {
    system: `You are a ${role}. ${TASK[role]} Output only FILE: <path> and CODE: blocks.`,
    user: `Ticket #${id}: ${title}\nDescription: ${description}\nContext: ${listRepr(context)}\nProvide the implementation.`,
  };
}

/** Each developer has a branch of their own for a ticket. */
export function developerBranch(role: DeveloperRole, { id, title }: Pick<Ticket, 'id' | 'title'>): string {
  const words = title.toLowerCase().replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
  return `feat/ticket-${id}-${role}-${words || 'service'}`;
}

export const developerCommitMessage = (role: DeveloperRole, { id, title }: Pick<Ticket, 'id' | 'title'>) =>
  `feat(${role}): implement ${title} [ticket #${id}]`;
