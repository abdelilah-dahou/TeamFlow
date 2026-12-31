// All requests, in the order they are sent. See README.md for what each field means.
import { accounts } from './requests/accounts.mjs';
import { agents } from './requests/agents.mjs';
import { outside } from './requests/outside.mjs';
import { work } from './requests/work.mjs';

/** What must exist before the first request. */
export function prepare({ fakes }) {
  fakes.store.create('parity-owner/shop');
}

export const requests = [...accounts, ...work, ...agents, ...outside];
