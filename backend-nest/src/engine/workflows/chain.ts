import { askChainDeveloper, handInChainWork } from '../chain/developer.js';
import { planChain } from '../chain/plan.js';
import { reportChainTests } from '../chain/qa.js';
import { engineDeps } from '../deps.js';
import type { Turn } from '../graph/graph-state.js';
import type { ModelProgress } from '../model/generate-text.js';
import { askUntilDone, begin, fail, release, waitForTests, withPause } from './turn-steps.js';

async function plan(traceId: number, turn: Turn) {
  'use step';
  return planChain(engineDeps(), traceId, turn);
}

async function ask(traceId: number, turn: Turn, progress: ModelProgress | null) {
  'use step';
  return askChainDeveloper(engineDeps(), traceId, turn, progress);
}
// Its own rules decide about a second request, which costs money.
ask.maxRetries = 0;

async function handIn(traceId: number, turn: Turn) {
  'use step';
  return withPause((step) => handInChainWork(engineDeps(), traceId, turn, step));
}

async function report(traceId: number, turn: Turn) {
  'use step';
  return withPause(({ isLastTry }) => reportChainTests(engineDeps(), traceId, turn, isLastTry));
}

/** Everyone has one turn, in a fixed order: tech lead, backend, frontend, QA, and DevOps, who asks a person. */
export async function chainWorkflow(traceId: number) {
  'use workflow';
  try {
    let turn = await begin(traceId);
    while (turn) {
      if (turn.node === 'developer') {
        const mine: Turn = turn;
        await askUntilDone((progress) => ask(traceId, mine, progress));
        turn = await handIn(traceId, mine);
      } else if (turn.node === 'qa') {
        await waitForTests(traceId, turn);
        turn = await report(traceId, turn);
      } else turn = await (turn.node === 'release' ? release : plan)(traceId, turn);
    }
  } catch (error) {
    await fail(traceId);
    throw error;
  }
}
