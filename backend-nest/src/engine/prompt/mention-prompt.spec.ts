import { checkFunctionData } from '../../../test/function-data.js';
import { planPrompt } from '../pm/plan-prompt.js';
import { mentionPrompt } from './mention-prompt.js';

const MARKERS = { material: 'TICKET-0123456789abcdef', request: 'REQUEST-0123456789abcdef' };

checkFunctionData('prompts', {
  mention: (ticket, prompt, agentKey, context, comments, toolNames) =>
    mentionPrompt({
      agentKey, prompt, context, toolNames,
      ticket: { id: 7, status: 'todo', priority: 'medium', ...ticket },
      project: { name: 'Parity Shop', description: 'A small shop' },
      comments: comments.map(([author, body]: [string | null, string]) => ({ author, body })),
    }, MARKERS),
  plan: (project, creatorName, plan, context) => planPrompt({ project, creatorName, plan, context }, MARKERS),
});
