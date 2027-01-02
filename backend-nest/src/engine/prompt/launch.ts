import { isPrivileged, type WorkspaceUser } from '../../common/access.js';
import type { AgentExecutionTrace } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import { logError } from '../safety/log-error.js';
import { agentUser } from '../registry/agent-users.js';
import { extractAgentTags } from '../registry/mentions.js';
import { resolveAgentKey } from '../registry/registry.js';
import { AGENT_SEATS } from '../registry/seats.js';
import { failStaleRuns, launchRun } from '../run-launcher.js';
import { RunRefusedError } from '../run-limits.js';
import type { PromptState } from './run-state.js';

/** The agents a comment asks, each once and in order. */
export function mentionedAgents(text: string): string[] {
  const tags = extractAgentTags(text);
  if (tags.includes('all')) return AGENT_SEATS.filter(({ blueprintSeat }) => blueprintSeat).map(({ key }) => key);
  return [...new Set(tags.map(resolveAgentKey))];
}

/**
 * Starts the answers to a saved comment that mentions agents. Only for people who may run agents:
 * what an agent writes never starts another one. Null when nothing starts; the comment stays.
 */
export async function answerMentions(
  deps: EngineDeps,
  { taskId, body, author }: { taskId: number; body: string; author: WorkspaceUser & { agentKey?: string } },
): Promise<AgentExecutionTrace | null> {
  if (author.agentKey || !isPrivileged(author)) return null;
  const agents = mentionedAgents(body);
  if (!agents.length) return null;
  const state: Omit<PromptState, 'mode' | 'phase'> = { prompt: body, agents, askedBy: author.id, deployment: 'none', answered: 0 };
  try {
    await failStaleRuns(deps, { taskId });
    const { trace, alreadyRunning } = await launchRun(deps, { taskId, kind: 'prompt', state });
    return alreadyRunning ? null : trace;
  } catch (error) {
    // The comment is saved already: an error here would make people write it again.
    logError(`Ticket ${taskId}: the mentioned agents were not started.`, error, deps.env);
    if (error instanceof RunRefusedError && ['too_many_runs', 'no_ai_access'].includes(error.reason)) {
      await explain(deps, { taskId, agentKey: agents[0], reason: error.message, author }).catch((problem) =>
        logError(`Ticket ${taskId}: the reason could not be written on the ticket.`, problem, deps.env),
      );
    }
    return null;
  }
}

/** The comment is there and nobody answers, so the first agent that was asked says why. */
async function explain(
  deps: EngineDeps,
  { taskId, agentKey, reason, author }: { taskId: number; agentKey: string; reason: string; author: WorkspaceUser },
) {
  const { id: authorId } = await agentUser(deps, agentKey, author.organizationId!);
  await deps.db.comment.create({ data: { taskId, authorId, body: `I did not start on your comment. ${reason}` } });
}
