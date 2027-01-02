import { listRepr } from '../code/python-repr.js';
import type { ModelPrompt } from '../model/types.js';
import { materialRule, quote, type Markers } from '../safety/quote.js';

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

/** Our own words; the reason itself is people's text, or the output of their tests, and stands in the material. */
export const SENT_BACK = 'Earlier work on this ticket was sent back. The reason is in the material: solve it.';
export const sentBack = (rejection?: string | null) => (rejection ? `\nWhy earlier work was sent back:\n${rejection}` : '');

interface Work {
  context: readonly string[];
  rejection?: string | null;
}

/** A changed prompt gives other answers: parity/runs/README.md says how to record one. */
export function developerPrompt(
  role: DeveloperRole,
  { id, title, description }: Ticket,
  { context, rejection }: Work,
  { material }: Markers,
): ModelPrompt {
  const about = `Ticket #${id}: ${title}\nDescription: ${description}\nContext: ${listRepr(context)}${sentBack(rejection)}`;
  return {
    system: `You are a ${role}. ${TASK[role]} Output only FILE: <path> and CODE: blocks.\n${materialRule(material)}`,
    user: `${quote(material, about)}\n${rejection ? `${SENT_BACK}\n` : ''}Provide the implementation.`,
  };
}

/** Each developer has a branch of their own for a ticket. */
export function developerBranch(role: DeveloperRole, { id, title }: Pick<Ticket, 'id' | 'title'>): string {
  const words = title.toLowerCase().replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
  return `feat/ticket-${id}-${role}-${words || 'service'}`;
}

export const developerCommitMessage = (role: DeveloperRole, { id, title }: Pick<Ticket, 'id' | 'title'>) =>
  `feat(${role}): implement ${title} [ticket #${id}]`;
