import type { RunKind } from '../repository-rule.js';
import { chainWorkflow } from './chain.js';
import { customAgentWorkflow } from './custom-agent.js';
import { graphWorkflow } from './graph.js';
import { promptWorkflow } from './prompt.js';

/** A run's workflow gets the id of its run row, never ticket text or secrets: Vercel stores inputs. */
export type RunWorkflow = (traceId: number) => Promise<unknown>;

/** No `release` here: only the approval of a person starts one (release/decide.ts). */
export const RUN_WORKFLOWS: Partial<Record<RunKind, RunWorkflow>> = {
  chain: chainWorkflow,
  custom: customAgentWorkflow,
  graph: graphWorkflow,
  prompt: promptWorkflow,
};
