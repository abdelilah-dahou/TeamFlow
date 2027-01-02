import { CUSTOM_AGENT_PREFIX } from '../engine/registry/registry.js';

/**
 * The only bots tickets can go to, by the name their seat was made with. The relay on the bots'
 * computer has the same list (cli/teamflow_cli/bot_relay.py); a new bot has to be added to both.
 * The titles are what people see here. A bot follows the instructions it has in Orca.
 */
export const BOTS = [
  { slug: 'abdelilah', name: 'Abdelilah', title: 'Runs and improves a live website' },
  { slug: 'asta', name: 'Asta', title: 'Explores, coordinates and follows up the work on a project' },
  { slug: 'audit', name: 'audit', title: 'Looks for mistakes and risks in finished work' },
  { slug: 'identity-hub', name: 'identity hub', title: 'Coordinates and tracks the identity hub project' },
  { slug: 'selfclick', name: 'selfclick', title: 'Click and lead fraud detection, and defence against it' },
  { slug: 'software-factory', name: 'software factory', title: 'Builds, reads and coordinates software projects' },
] as const;

export const BOT_KEYS = BOTS.map(({ slug }) => `${CUSTOM_AGENT_PREFIX}${slug}`);

/** The bot a seat stands for, or null. */
export function botOf(agentKey: string | undefined): string | null {
  return BOTS.find(({ slug }) => agentKey === `${CUSTOM_AGENT_PREFIX}${slug}`)?.slug ?? null;
}

/** Seats of listed bots that can get a ticket in this workspace. */
export const botSeats = (organizationId: number) => ({
  organizationId, isActive: true, agentKey: { in: BOT_KEYS }, customAgent: { isNot: null },
});
