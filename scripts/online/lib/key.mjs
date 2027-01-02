// Where the Gemini key is: typed on this computer (gemini.env), or added by the owner on vercel.com.
// Only its name, place and date are looked at on Vercel, never its value.
import { exists, keyMissing, readMade, saveMade, Stop } from './files.mjs';
import { findProject, storedForProduction, teamId } from './vercel.mjs';
import { TARGET } from './target.mjs';

const KEY = 'GEMINI_API_KEY';

/**
 * `onVercel`: there is one for Production. `send`: the one of this computer goes there. A key that changed
 * on Vercel since this command sent one was typed there by the owner, so it stays.
 */
export async function findKey(team, project) {
  const stored = await storedForProduction(team, project, KEY);
  const typedThere = Boolean(stored) && stored.updatedAt !== readMade().keySentAt;
  return { onVercel: Boolean(stored), typedThere, send: exists('gemini.env') && !typedThere, readable: Boolean(stored) && stored.type !== 'sensitive' };
}

/** The same, when nothing else has asked Vercel yet. Without a project of ours there is no key there. */
export async function lookForKey() {
  const none = { onVercel: false, typedThere: false };
  const { id } = readMade().projects.api ?? {};
  if (!id) return none;
  const team = await teamId();
  const project = await findProject(team, TARGET.projects.api.name);
  return project?.id === id ? findKey(team, project) : none;
}

/** Agents without a key only fail, so they stay off until there is one. */
export async function requireKeyForAgents(so = ', and the agents are on. Without a key they only fail; agents-off switches them off') {
  if (exists('gemini.env') || (await lookForKey()).onVercel) return;
  throw new Stop(keyMissing(so));
}

/** Notes which key is ours, to see later whether the owner changed it. */
export async function noteSentKey(team, project) {
  const { updatedAt } = (await storedForProduction(team, project, KEY)) ?? {};
  saveMade({ ...readMade(), keySentAt: updatedAt });
}

/** What the settings part says about a key it does not send. Without agents nobody misses one. */
export function tellAboutKey({ typedThere, readable }) {
  if (!typedThere) return;
  console.log(`  ${KEY}: on Vercel already, stays as it is${exists('gemini.env') ? '. The one of this computer is not used; to use it, the owner removes the other one first' : ''}`);
  if (readable) console.log(`  WARNING, ${KEY}: it can be read on Vercel. The owner adds it again as a Secret.`);
}
