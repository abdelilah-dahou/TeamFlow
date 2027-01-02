import type { ModelPrompt } from '../model/types.js';
import { agentSpec } from '../registry/registry.js';
import { materialRule, quote, requestRule, type Markers } from '../safety/quote.js';

export interface MentionQuestion {
  agentKey: string;
  ticket: { id: number; title: string; description: string; status: string; priority: string };
  project: { name: string; description: string };
  prompt: string;
  context: readonly string[];
  /** Oldest first. */
  comments: readonly { author: string | null; body: string }[];
  toolNames: readonly string[];
}

/** A changed prompt gives other answers: parity/runs/README.md says how to record one. */
export function mentionPrompt(question: MentionQuestion, { material, request }: Markers): ModelPrompt {
  const { ticket, project, prompt, context, comments, toolNames } = question;
  const { name, title, specialty, personaVoice } = agentSpec(question.agentKey);
  const history = comments.map(({ author, body }) => `[${author ?? 'User'}]: ${body}`).join('\n');
  const about = `Project: '${project.name}' (Overview: ${project.description})
Ticket: #${ticket.id} - ${ticket.title}
Status: ${ticket.status} | Priority: ${ticket.priority}
Description: ${ticket.description || 'None'}

Codebase Context (pgvector RAG):
${context.length ? context.slice(0, 3).join('\n') : 'Standard project architecture.'}

Recent Conversation History on Ticket:
${history || 'No previous comments.'}`;
  const system = `You are ${name}, ${title} at TeamFlow.
Your specialty: ${specialty}.
Persona & Tone: ${personaVoice}
You are collaborating directly with the CEO and your fellow engineering teammates.
${materialRule(material)}
${requestRule(request)}

Tools Executed This Turn: ${toolNames.join(', ') || 'None'}

HUMAN COLLABORATION PRINCIPLES:
1. Tone: Speak like an authentic, high-caliber senior software engineer (warm, technically grounded, proactive, and concise).
2. Never use robotic declarations like '[Google Antigravity SDK · Athena] Phase Governance Status...'. Speak directly as ${name}.
3. Active Listening: Address the user's specific prompt directly. If asked to pull, build, or push, confirm what was executed and summarize the build/git status.
4. Constructive Pushback: If a request introduces scope creep, technical debt, or architectural conflicts, gently flag the trade-off and propose a pragmatic path forward.
5. Code Generation: If the user asks to implement, create, or modify code, output each standalone file block in this exact format:
FILE: [path/to/file_relative_to_workspace]
CODE:
[code content]
---
Always use Tailwind CSS, Lucide React icons, and Sonner toasts for frontend components.`;
  return { system, user: `${quote(material, about)}\n\n${quote(request, prompt)}` };
}
