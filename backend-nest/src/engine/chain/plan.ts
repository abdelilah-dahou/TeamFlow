import { ticketBranch } from '../code/read-answer.js';
import type { EngineDeps } from '../deps.js';
import type { GraphRun, Turn } from '../graph/graph-state.js';
import { finishTurn, loadTurn, presentTurn } from '../graph/turns.js';
import { findSimilar } from '../rag/knowledge.js';
import { agentSpec } from '../registry/registry.js';
import { chainStep, titled } from './chain-step.js';
import { newContract, type Clause } from './contract.js';

const FILES = 2;

export function planComment({ id, title, project }: GraphRun['task'], contract: readonly Clause[]): string {
  return (
    `${titled('tech_lead')}**Sprint Planning Handoff to @backend_core:**\n\n` +
    `Hey ${agentSpec('backend').name}! I analyzed ticket **#${id} : ${title}** for project **\`${project.name}\`** ` +
    'and established our **Validation Contract (Definition of Done)**:\n\n' +
    `**Validation Contract (${contract.length} independent assertions):**\n` +
    `${contract.map((clause) => `  - **[${clause.id}]** ${clause.assertion}`).join('\n')}\n\n` +
    '**Architectural Directives:**\n' +
    '- Clean domain separation with robust Django / FastAPI REST endpoints and boundary guards.\n' +
    '- All work goes on the branch of this ticket, never directly to `main`.\n' +
    '- GitHub Actions builds and tests the branch before a person is asked about the release.\n\n' +
    `The branch is \`${ticketBranch({ id, title })}\`. Handing off to @backend_core for backend implementation!`
  );
}

/** The tech lead writes down what "done" means and hands the ticket to the backend developer. */
export async function planChain(deps: EngineDeps, traceId: number, turn: Turn): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const { task, organizationId, state } = run;
    const question = `${task.title} ${task.description} ${state.instruction ?? ''}`;
    const found = await findSimilar(deps, question, { organizationId, projectId: task.projectId }, FILES);
    const contract = newContract(task.title);
    const content = planComment(task, contract);
    await finishTurn(deps, run, 'tech_lead', async (tx) => {
      await tx.task.update({
        where: { id: run.taskId },
        data: { validationContract: contract.map((clause) => ({ ...clause })), contractComplianceScore: 0, status: 'in_progress' },
      });
      return {
        step: chainStep({ step: 1, from: 'tech_lead', to: 'backend', action: 'Validation Contract & Architecture Handoff', content }),
        comment: content,
        activities: [['agent_handoff', { from: 'tech_lead', to: 'backend', step: 'validation_contract_defined', contract_items: contract.length }]],
        event: {
          type: 'handoff',
          recipientKey: 'backend_core',
          message: 'I finished the initial architecture step and handed the validation contract to backend.',
          currentWork: 'Waiting for backend update',
          remainingWork: ['backend step', 'frontend step', 'QA decision', 'merge review', 'release step'],
        },
        state: { retrieved_context: found.map((file) => file.content), developer: 'backend' },
        next: 'developer',
      };
    });
  }
  return presentTurn(deps, traceId);
}
