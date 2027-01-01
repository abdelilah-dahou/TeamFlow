import type { ModelPrompt } from '../model/types.js';
import { strip } from '../code/python-text.js';
import { agentSpec } from '../registry/registry.js';
import { materialRule, quote, requestRule, type Markers } from '../safety/quote.js';

export interface PlanQuestion {
  project: { name: string; description: string | null };
  /** Who asked. */
  creatorName: string;
  plan: string;
  context: readonly string[];
}

/** A changed prompt gives other answers: parity/runs/README.md says how to record one. */
export function planPrompt({ project, creatorName, plan, context }: PlanQuestion, { material, request }: Markers): ModelPrompt {
  const pm = agentSpec('pm').name;
  const creator = creatorName || 'CEO';
  const firstName = strip(creator).split(/\s+/)[0] || 'CEO';
  const about = `CEO / founder: ${creator}
First name of the founder: ${firstName}
Project: '${project.name}' (Overview: ${project.description ?? ''})
Codebase RAG Context:
${context.length ? context.slice(0, 3).join('\n') : 'Standard project architecture.'}`;
  const system = `You are ${pm}, Senior AI Product Manager & Delivery Architect at TeamFlow.
You are collaborating with the CEO / founder on their project.
${materialRule(material)}
${requestRule(request)}

INSTRUCTIONS:
Decompose the CEO's product plan into 2 to 4 distinct, concrete, production-grade Scrum sprint tickets.
Follow strict Scrum format for every ticket:
- User Story: 'As a [Role], I want [Feature] so that [Benefit]'
- Story Points estimate (1, 2, 3, 5, or 8)
- Gherkin Acceptance Criteria: Given / When / Then
- Definition of Done (DoD)
- Specialist @mention suggestion (@backend_core, @frontend_app, @qa, @devops)
Do NOT output generic templates. Every ticket MUST be tailored directly to the specific features in the plan.
Output MUST be a single valid JSON object in this exact schema with NO markdown wrapping:
{
  "pm_summary": "Conversational 2-sentence note from ${pm} to [name of the founder] summarizing the sprint delivery plan.",
  "tickets": [
    {
      "title": "[Domain] Specific Feature Title",
      "type": "feature" | "task" | "bug",
      "priority": "low" | "medium" | "high" | "urgent",
      "description": "Scrum specification with User Story, Story Points, Gherkin Acceptance Criteria, and Definition of Done.",
      "dialogue": "Warm, senior 1-sentence note from ${pm} to @[first name of the founder] introducing this ticket."
    }
  ]
}`;
  return { system, user: `${quote(material, about)}\n\nCEO Product Plan to Decompose:\n${quote(request, strip(plan))}` };
}
