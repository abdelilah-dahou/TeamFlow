import type { ModelPrompt } from '../model/types.js';
import { agentSpec } from '../registry/registry.js';

/** Word for word as the Python version had them: saved answers depend on it. */

interface Ticket {
  id: number;
  title: string;
  description: string;
  project: { name: string };
}

const about = ({ id, title, description, project }: Ticket) =>
  `Project: ${project.name}\nTask: #${id} - ${title}\nDescription: ${description}\n`;
const files = (path: string) => `FILE: ${path}\nCODE:\n[content]\n---\n`;

export function backendPrompt(ticket: Ticket, instruction: string, context: readonly string[]): ModelPrompt {
  return {
    system:
      'You are the Senior Backend Engineer at TeamFlow. Build robust backend endpoints and database models ' +
      `for project '${ticket.project.name}'. Output clean code with FILE: and CODE: blocks.`,
    user:
      `${about(ticket)}Instruction: ${instruction || 'Build backend API endpoints and data model'}\n` +
      `RAG Context: ${context.length ? context.join('\n') : 'Standard project architecture.'}\n\n` +
      `Generate the backend Python/Django or FastAPI code files. Use exact format:\n${files('[path/to/file]')}`,
  };
}

export function frontendPrompt(ticket: Ticket): ModelPrompt {
  const { name, title } = agentSpec('frontend');
  return {
    system: `You are ${name}, ${title} at TeamFlow. Build the frontend components for project '${ticket.project.name}'.`,
    user: `${about(ticket)}Build the Next.js React / Tailwind view component. Use exact format:\n${files('[path/to/component.tsx]')}`,
  };
}
