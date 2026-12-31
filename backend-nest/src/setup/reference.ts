import { PLANS } from '../billing/plans.js';
import { AGENT_SEATS } from '../engine/registry/seats.js';
import { SetupError, type Terminal } from './terminal.js';

/** Plans and built-in agents are code, and accounts of agents are made at first use, so there is nothing to load. */
export function checkReference({ say }: Pick<Terminal, 'say'>): void {
  const agents = new Set(AGENT_SEATS.map(({ key }) => key));
  const plans = new Set(PLANS.map(({ tier }) => tier));
  if (agents.size !== 10 || plans.size !== 3) {
    throw new SetupError(`Expected 10 built-in agents and 3 plans, found ${agents.size} and ${plans.size}.`);
  }
  say(`Nothing to load: ${agents.size} built-in agents and ${plans.size} plans are part of the code.`);
}
