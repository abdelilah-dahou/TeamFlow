import type { GraphState } from './graph-state.js';
import type { Event } from './turns.js';

interface Words {
  name: string;
  queued: Event;
  started: Event;
  finished: Event | null;
}

/** What the live feed says at the beginning and the end of a run. */
export const WORDS: Record<GraphState['mode'], Words> = {
  graph: {
    name: 'orchestration run',
    queued: {
      type: 'queued',
      message: 'The autonomous graph run is queued and waiting for an agent worker.',
      currentWork: 'Waiting for worker capacity',
      remainingWork: ['ticket analysis', 'specialist work', 'review', 'QA', 'release handoff'],
    },
    started: {
      type: 'started',
      senderKey: 'tech_lead',
      message: 'I am reviewing the ticket context and deciding which specialist should take the first work item.',
      currentWork: 'Analyzing ticket scope and project context',
      remainingWork: ['specialist work', 'review', 'QA decision', 'release handoff'],
    },
    finished: {
      type: 'completed',
      message: 'The orchestration run has finished. Review the recorded artifacts and validation evidence before accepting the result.',
      currentWork: 'Run completed',
      remainingWork: [],
    },
  },
  chain: {
    name: 'agent run',
    queued: {
      type: 'queued',
      message: 'The sequential swarm run is queued and waiting for an agent worker.',
      currentWork: 'Waiting for worker capacity',
      remainingWork: ['planning', 'backend', 'frontend', 'QA', 'merge review', 'release handoff'],
    },
    started: {
      type: 'started',
      senderKey: 'tech_lead',
      message: 'Sarah Jenkins (AI) is defining the validation contract and preparing the first backend handoff.',
      currentWork: 'Defining scope and validation contract',
      remainingWork: ['backend step', 'frontend step', 'QA decision', 'merge review', 'release step'],
    },
    finished: null,
  },
};
