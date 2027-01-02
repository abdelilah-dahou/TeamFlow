import { checkFunctionData } from '../../../test/function-data.js';
import { newContract } from './contract.js';
import { planComment } from './plan.js';
import { backendPrompt, frontendPrompt } from './prompts.js';

const MARKERS = { material: 'TICKET-0123456789abcdef', request: 'REQUEST-0123456789abcdef' };

checkFunctionData('prompts', {
  chain: (fields: { title: string; description: string }, instruction: string, context: string[]) => {
    const ticket = { id: 7, ...fields, project: { name: 'Parity Shop' } };
    const contract = newContract(ticket.title);
    return {
      backend: backendPrompt(ticket, { instruction, context }, MARKERS),
      frontend: frontendPrompt(ticket, {}, MARKERS),
      validation_contract: contract,
      plan_comment: planComment(ticket as Parameters<typeof planComment>[0], contract),
    };
  },
});
