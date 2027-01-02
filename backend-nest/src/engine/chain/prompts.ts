import { SENT_BACK, sentBack } from '../graph/prompts.js';
import type { ModelPrompt } from '../model/types.js';
import { agentSpec } from '../registry/registry.js';
import { materialRule, quote, requestRule, type Markers } from '../safety/quote.js';

/** A changed prompt gives other answers: parity/runs/README.md says how to record one. */

interface Ticket {
  id: number;
  title: string;
  description: string;
  project: { name: string };
}

interface Work {
  /** What the person asked for who started the chain. */
  instruction?: string;
  context?: readonly string[];
  /** Why earlier work was sent back. */
  rejection?: string | null;
}

const about = ({ id, title, description, project }: Ticket) =>
  `Project: ${project.name}\nTask: #${id} - ${title}\nDescription: ${description}`;
const files = (path: string) => `FILE: ${path}\nCODE:\n[content]\n---\n`;

export function backendPrompt(ticket: Ticket, { instruction, context = [], rejection }: Work, markers: Markers): ModelPrompt {
  const { material, request } = markers;
  const found = `RAG Context: ${context.length ? context.join('\n') : 'Standard project architecture.'}`;
  return {
    system:
      'You are the Senior Backend Engineer at TeamFlow. Build robust backend endpoints and database models ' +
      'for the project of the ticket. Output clean code with FILE: and CODE: blocks.\n' +
      materialRule(material) + (instruction ? `\n${requestRule(request)}` : ''),
    user:
      `${quote(material, `${about(ticket)}\n${found}${sentBack(rejection)}`)}\n` +
      `Instruction: ${instruction ? `\n${quote(request, instruction)}` : 'Build backend API endpoints and data model'}\n\n` +
      `${rejection ? `${SENT_BACK}\n` : ''}Generate the backend Python/Django or FastAPI code files. Use exact format:\n${files('[path/to/file]')}`,
  };
}

export function frontendPrompt(ticket: Ticket, { rejection }: Pick<Work, 'rejection'>, { material }: Markers): ModelPrompt {
  const { name, title } = agentSpec('frontend');
  return {
    system: `You are ${name}, ${title} at TeamFlow. Build the frontend components for the project of the ticket.\n${materialRule(material)}`,
    user:
      `${quote(material, about(ticket) + sentBack(rejection))}\n${rejection ? `${SENT_BACK}\n` : ''}` +
      `Build the Next.js React / Tailwind view component. Use exact format:\n${files('[path/to/component.tsx]')}`,
  };
}
