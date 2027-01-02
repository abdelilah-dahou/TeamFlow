// What Vercel says about the bot relay. Its secret is never looked at, only the number of the workspace.
import { Stop } from './files.mjs';
import { visibleValue } from './vercel.mjs';

/** A relay that somebody changed or removed on Vercel is not put back by a later version. */
export async function requireSameRelay(team, project, { relayWorkspace }) {
  if (!relayWorkspace) return;
  if ((await visibleValue(team, project, 'BOT_RELAY_WORKSPACE_ID')) !== String(relayWorkspace)) {
    throw new Stop('Somebody changed the bot relay on Vercel. Say what you want first: relay-on or relay-off.');
  }
}
