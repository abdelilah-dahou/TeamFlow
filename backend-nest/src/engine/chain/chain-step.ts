import type { Prisma } from '../../generated/prisma/client.js';
import { agentSpec } from '../registry/registry.js';

export type Member = 'tech_lead' | 'backend' | 'frontend' | 'qa' | 'devops';

function member(key: Member) {
  const { name, role, title } = agentSpec(key);
  return { key, name, role, title, avatar: name.slice(0, 2).toUpperCase() };
}

/** The heading of the comments of the chain. */
export function titled(key: Member): string {
  const { name, title } = agentSpec(key);
  return `**${name} - ${title}**\n\n`;
}

interface ChainStep {
  step: number;
  from: Member;
  to: Member | { name: string; role: string };
  action: string;
  content: string;
  more?: Prisma.InputJsonObject;
}

/** One line for the list of steps of the run. The ticket page shows `agent_role` and `message`. */
export const chainStep = ({ step, from, to, action, content, more }: ChainStep) => (commentId: number | null): Prisma.InputJsonObject => ({
  step,
  agent: member(from),
  target_agent: typeof to === 'string' ? member(to) : to,
  action,
  comment_id: commentId,
  content,
  ...more,
  agent_role: agentSpec(from).name,
  message: action,
});
