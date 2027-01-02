import { getStepMetadata } from 'workflow';
import { engineDeps } from '../deps.js';
import { askDeveloper, handInWork, startWork } from '../graph/developer.js';
import type { Turn } from '../graph/graph-state.js';
import { takeLeadTurn, takeSeoTurn } from '../graph/lead.js';
import { reportTests } from '../graph/qa.js';
import type { ModelProgress } from '../model/generate-text.js';
import { askUntilDone, begin, fail, release, waitForTests, withPause } from './turn-steps.js';

async function plan(traceId: number, turn: Turn) {
  'use step';
  return turn.node === 'seo' ? takeSeoTurn(engineDeps(), traceId, turn) : takeLeadTurn(engineDeps(), traceId, turn);
}

async function start(traceId: number, turn: Turn) {
  'use step';
  await startWork(engineDeps(), traceId, turn);
}

async function ask(traceId: number, turn: Turn, progress: ModelProgress | null) {
  'use step';
  return askDeveloper(engineDeps(), traceId, turn, progress);
}
// Its own rules decide about a second request, which costs money.
ask.maxRetries = 0;

async function handIn(traceId: number, turn: Turn) {
  'use step';
  return withPause((step) => handInWork(engineDeps(), traceId, turn, step));
}

async function report(traceId: number, turn: Turn) {
  'use step';
  return reportTests(engineDeps(), traceId, turn, getStepMetadata().stepId);
}

async function develop(traceId: number, turn: Turn) {
  await start(traceId, turn);
  await askUntilDone((progress) => ask(traceId, turn, progress));
  return handIn(traceId, turn);
}

async function verify(traceId: number, turn: Turn) {
  await waitForTests(traceId, turn);
  return report(traceId, turn);
}

/** The agents work on a ticket in turns until one of them says who is next: nobody. */
export async function graphWorkflow(traceId: number) {
  'use workflow';
  try {
    let turn = await begin(traceId);
    while (turn) {
      if (turn.node === 'developer') turn = await develop(traceId, turn);
      else if (turn.node === 'qa') turn = await verify(traceId, turn);
      else if (turn.node === 'release') turn = await release(traceId, turn);
      else turn = await plan(traceId, turn);
    }
  } catch (error) {
    await fail(traceId);
    throw error;
  }
}
