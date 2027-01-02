// Clerk's two keys. The publishable one is public: clerk.env on this computer holds it, and both projects get
// it. The secret one is typed on vercel.com by the owner, for the API only. Only its name, place and kind are
// looked at, never its value, and it is never sent or changed from here.
// It can also work without the secret key: when Clerk's session token carries the e-mail address and whether it
// is verified. Nobody can see that from here, so clerk.env has to say it: CLERK_SESSION_CLAIMS=on.
import { exists, readMade, readSettings, Stop } from './files.mjs';
import { findProject, storedForProduction, teamId } from './vercel.mjs';
import { TARGET } from './target.mjs';

const PUBLIC = 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY';
const SECRET = 'CLERK_SECRET_KEY';
export const CLAIMS = 'CLERK_SESSION_CLAIMS';

/** The address of the Clerk application, which its publishable key holds: "pk_test_" + base64 of "host$". */
export function clerkHost(key) {
  const [, encoded] = /^pk_(?:test|live)_([A-Za-z0-9+/]+=*)$/.exec(key ?? '') ?? [];
  const text = Buffer.from(encoded ?? '', 'base64').toString();
  // Written again it must be the same: reading alone also accepts a key with letters too many or missing.
  const isWhole = Buffer.from(text).toString('base64').replace(/=+$/, '') === encoded?.replace(/=+$/, '');
  return isWhole ? /^((?:[a-z0-9-]+\.)+[a-z]+)\$$/.exec(text)?.[1] : undefined;
}

export const isForDevelopment = (key) => key.startsWith('pk_test_');

/** The publishable key, if it is one that may go online the way that was asked. No message shows what the file holds. */
export function publicClerkKey({ tryOut }) {
  const { [PUBLIC]: key, ...others } = exists('clerk.env') ? readSettings('clerk.env') : {};
  if ([key, ...Object.values(others)].some((value) => value?.startsWith('sk_'))) {
    throw new Stop(`clerk.env holds a secret key of Clerk. Remove it there: it belongs only on Vercel, as ${SECRET} of ${TARGET.projects.api.name}.`);
  }
  if (!clerkHost(key)) throw new Stop(`clerk.env in ${TARGET.folder} needs ${PUBLIC}, the whole publishable key of the Clerk application (it starts with pk_).`);
  const web = readMade().projects.web?.address;
  if (!isForDevelopment(key) && (!web || new URL(web).hostname.endsWith('.vercel.app'))) {
    throw new Stop('clerk.env holds a production key (pk_live_). Clerk does not accept those on a vercel.app address; they need a domain of your own.');
  }
  if (isForDevelopment(key) && !tryOut) {
    throw new Stop('clerk.env holds a development key (pk_test_). It is only for a private try-out: add --private-try-out.');
  }
  return key;
}

/** Whether clerk.env says that the session token carries the claims. */
export function claimsInToken() {
  const said = (exists('clerk.env') && readSettings('clerk.env')[CLAIMS]?.trim().toLowerCase()) || 'off';
  if (!['on', 'off'].includes(said)) throw new Stop(`${CLAIMS} in clerk.env must be "on" or "off".`);
  return said === 'on';
}

export const secretMissing = () => `The secret key of Clerk is missing on Vercel, so nobody could sign in. Either the owner adds the claims email, email_verified and name to the session token in Clerk, and clerk.env gets ${CLAIMS}=on (docs/GOING_ONLINE.md, step 3); or the owner adds ${SECRET} (it starts with sk_) there, for Production, as a Secret: https://vercel.com/${TARGET.team}/${TARGET.projects.api.name}/settings/environment-variables?create=1&key=${SECRET}&envs=production&type=secret`;

/** Whether Vercel has the secret key for Production. Stops when other places can use it too. */
export async function findClerkSecret(team, project) {
  const stored = await storedForProduction(team, project, SECRET);
  if (stored && [stored.target].flat().join() !== 'production') throw new Stop(`${SECRET} on Vercel is not for Production only. Remove it there first.`);
  return { onVercel: Boolean(stored), readable: Boolean(stored) && stored.type !== 'sensitive' };
}

/** The same, when nothing else has asked Vercel yet. Undefined while the API project is not made. */
export async function lookForClerkSecret() {
  const { id } = readMade().projects.api ?? {};
  if (!id) return undefined;
  const team = await teamId();
  const project = await findProject(team, TARGET.projects.api.name);
  return project?.id === id ? findClerkSecret(team, project) : undefined;
}

/** TeamFlow learns who signs in with the secret key, or else from the claims. Without either it stops. */
export function requireClerkSecret({ onVercel, readable }, claims) {
  if (!onVercel && !claims) throw new Stop(secretMissing());
  if (!onVercel) return console.log(`  ${SECRET}: not needed, ${CLAIMS}=on. Whether the session token carries the claims shows only when somebody signs in`);
  console.log(`  ${SECRET}: on Vercel already, stays as it is`);
  if (readable) console.log(`  WARNING, ${SECRET}: it can be read on Vercel. The owner adds it again as a Secret.`);
}

/** For the plan: what is done and what is left, without stopping. */
export async function clerkState(options) {
  const words = async (look) => {
    try {
      return (await look()) ?? null;
    } catch (error) {
      if (error instanceof Stop) return error.message;
      throw error;
    }
  };
  let claimsUsed = false;
  return {
    key: await words(() => publicClerkKey(options) && null),
    secret: await words(async () => {
      const claims = claimsInToken();
      const onVercel = (await lookForClerkSecret())?.onVercel;
      claimsUsed = claims && !onVercel;
      return claims || onVercel ? null : secretMissing();
    }),
    claimsUsed,
  };
}
