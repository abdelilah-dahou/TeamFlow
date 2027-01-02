import type { EngineDeps } from '../deps.js';
import { retrieveContext } from '../rag/knowledge.js';
import { agentSpec } from '../registry/registry.js';
import type { GraphRun, Turn } from './graph-state.js';
import type { DeveloperRole } from './prompts.js';
import { announce, finishTurn, heading, loadTurn, presentTurn, type Outcome } from './turns.js';

const LEAD = 'tech_lead';

const WORK: { role: DeveloperRole | 'seo'; words: string[]; task: string }[] = [
  { role: 'backend', words: ['api', 'backend', 'token', 'auth', 'jwt'], task: 'Implement core logic & tests for: ' },
  { role: 'frontend', words: ['ui', 'frontend', 'board', 'modal', 'design'], task: 'Implement client UI/UX components for: ' },
  { role: 'seo', words: ['seo', 'audit'], task: 'Perform technical SEO audit on: ' },
];
const TAG = { backend: '@backend_core', frontend: '@frontend_app', seo: '@seo' };

/** Which specialists a ticket is for, from the words in it. The first one starts. */
export function planWork({ title, description }: { title: string; description: string }) {
  const text = `${title} ${description}`.toLowerCase();
  const found = WORK.filter(({ words }) => words.some((word) => text.includes(word))).map(({ role, task }) => ({ role, task: task + title }));
  return found.length ? found : [{ role: 'backend' as const, task: `Execute ticket: ${title}` }];
}

async function plan(deps: EngineDeps, run: GraphRun): Promise<Outcome> {
  const { task, organizationId } = run;
  const context = await retrieveContext(deps, `${task.title} ${task.description}`, { organizationId, projectId: task.projectId });
  const subtasks = planWork(task);
  const roles = subtasks.map(({ role }) => role).join(', ');
  const [{ role }] = subtasks;
  return {
    step: {
      action: 'orchestration_dispatch',
      message: `${agentSpec(LEAD).name} analyzed ticket and retrieved ${context.length} RAG architecture chunks. Dispatched subtasks to: ${roles}.`,
    },
    comment:
      `${heading(LEAD)}**Sprint Planning & Task Breakdown:**\n\n` +
      `- **Initiative:** Ticket #${task.id} (\`${task.title}\`) decomposed with ${context.length} architectural RAG context chunks.\n` +
      '- **Sprint Directives:** Strict workspace isolation, AST verification pre-commit, and unit test coverage.\n' +
      `- **Assigned Specialist:** ${TAG[role]} assigned for sprint implementation.\n` +
      `- **Subtasks:** ${roles}`,
    event: {
      type: 'handoff',
      recipientKey: role,
      message: `I finished the initial breakdown and assigned the first work item to ${role}.`,
      currentWork: 'Waiting for specialist update',
      remainingWork: ['specialist implementation', 'code review', 'QA decision', 'release handoff'],
      metadata: { subtasks },
    },
    state: { retrieved_context: context, subtasks, ...(role !== 'seo' && { developer: role }) },
    next: role === 'seo' ? 'seo' : 'developer',
  };
}

function review({ state }: GraphRun): Outcome {
  const target = state.pr_url || state.branch!;
  return {
    step: { action: 'pr_review', message: `${agentSpec(LEAD).name} recorded the review handoff for ${target} and routed it to the QA gate.` },
    comment:
      `${heading(LEAD)}**Review handoff to @qa:**\n\n` +
      `- **Change:** \`${target}\`\n` +
      '- **Review:** No automated code review runs at this step; a human reviewer should check the diff before release.\n' +
      '- **Next:** Routing to @qa for the automated checks.',
    activities: [['reviewed_pr', { pr_url: target }]],
    event: {
      type: 'handoff',
      recipientKey: 'qa',
      message: 'I completed the orchestration review step and handed the recorded result to QA for independent validation.',
      currentWork: 'Waiting for QA decision',
      remainingWork: ['QA decision', 'release handoff'],
    },
    next: 'qa',
  };
}

/**
 * The tech lead plans once, at the start. After that every turn of the lead has new work of a
 * developer, which goes to QA. Planning again after a rejection made some tickets go in circles.
 */
export async function takeLeadTurn(deps: EngineDeps, traceId: number, turn: Turn): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    await announce(deps, run, LEAD, {
      type: 'progress',
      message: 'I am checking the architecture context, current ticket state, and the safest next owner.',
      currentWork: 'Reviewing architecture and routing',
      remainingWork: ['specialist implementation', 'code review', 'QA decision', 'release handoff'],
    });
    const outcome = run.state.head_sha ? review(run) : await plan(deps, run);
    await finishTurn(deps, run, LEAD, () => outcome);
  }
  return presentTurn(deps, traceId);
}

/** The SEO agent has no tools and writes no files, so its ticket goes on to a developer. */
export async function takeSeoTurn(deps: EngineDeps, traceId: number, turn: Turn): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const { title } = run.task;
    await announce(deps, run, 'seo', {
      type: 'progress',
      message: "I am reviewing the ticket's technical SEO requirements and recording the audit step.",
      currentWork: 'Reviewing technical SEO requirements',
      remainingWork: ['SEO handoff', 'implementation', 'Tech Lead review', 'QA decision'],
    });
    await finishTurn(deps, run, 'seo', () => ({
      step: { action: 'seo_handoff', message: `${agentSpec('seo').name} recorded the SEO step for: ${title}. No page was checked.` },
      comment: `${heading('seo')}Recorded the SEO review step for \`${title}\`. No page was checked at this step; @backend_core writes the change next.`,
      activities: [['audited_seo', { title }]],
      event: {
        type: 'handoff',
        recipientKey: 'backend',
        message: 'I recorded the SEO step and handed the ticket to the backend developer, who writes the change.',
        currentWork: 'Waiting for the implementation',
        remainingWork: ['implementation', 'Tech Lead review', 'QA decision'],
      },
      state: { developer: 'backend' },
      next: 'developer',
    }));
  }
  return presentTurn(deps, traceId);
}
