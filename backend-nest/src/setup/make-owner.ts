import { passwordsAreOn } from '../common/modes.js';
import { hasUsablePassword, isReservedAgentEmail } from '../common/workspace.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { SetupError, type Terminal } from './terminal.js';

/** What makes somebody the owner of this TeamFlow. No web page can give the staff rights. */
export const OWNER = { role: 'ceo', isStaff: true };
/**
 * The Growth plan, because without Stripe nobody could move the workspace to it. Its agents may use
 * the AI keys; other workspaces wait for platform staff.
 */
export const OWNER_WORKSPACE = { subscriptionTier: 'growth', aiAllowed: true };

const USE = 'Use --list, or --account <id>, with --second-owner behind it when there is an owner already. Nothing was changed.';
const LISTED = 50;

/** Anybody can register, so a name can hold quotes, line breaks or colour codes that would fake a part of this list. */
export const shown = (text: string) => `"${text.replace(/["\p{C}\p{Zl}\p{Zp}]/gu, '?').slice(0, 80)}"`;

export const isAgent = ({ agentKey, email }: { agentKey: string; email: string }) => agentKey !== '' || isReservedAgentEmail(email);

async function list(db: PrismaClient, terminal: Terminal): Promise<void> {
  const people = await db.user.findMany({
    where: { agentKey: '' },
    orderBy: { id: 'desc' },
    take: LISTED,
    select: { id: true, email: true, agentKey: true, clerkId: true, isStaff: true, isSuperuser: true, dateJoined: true, organization: { select: { name: true } } },
  });
  terminal.say(people.length ? `Accounts of people, the newest first (at most ${LISTED}):` : 'Nobody has registered yet.');
  for (const person of people.filter((one) => !isAgent(one))) {
    const workspace = person.organization ? shown(person.organization.name) : 'none';
    const when = person.dateJoined.toISOString().slice(0, 16).replace('T', ' ');
    terminal.say(`id ${person.id}  ${shown(person.email)}  workspace ${workspace}  registered ${when} UTC  Clerk ${person.clerkId ? 'linked' : 'not linked'}${person.isStaff || person.isSuperuser ? '  OWNER' : ''}`);
  }
}

export type Env = Record<string, string | undefined>;

/** A linked Clerk account, or a password where passwords count. */
export const canSignIn = (person: { clerkId: string | null; password: string }, env: Env) =>
  Boolean(person.clerkId) || (passwordsAreOn(env) && hasUsablePassword(person.password));

async function promote(tx: Prisma.TransactionClient, id: number, second: boolean, env: Env): Promise<string> {
  // Two starts at the same moment would both see no owner yet.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(714002)`;
  const person = await tx.user.findUnique({ where: { id }, include: { organization: true } });
  if (!person) throw new SetupError(`There is no account ${id}. Nothing was changed.`);
  if (isAgent(person)) throw new SetupError(`Account ${id} belongs to an AI agent. Nothing was changed.`);
  if (person.isStaff) return 'already the owner';
  if (!person.isActive || person.userStatus !== 'active' || !canSignIn(person, env)) {
    throw new SetupError(`Nobody can sign in to account ${id}${passwordsAreOn(env) ? '' : ' with Clerk'}. Nothing was changed.`);
  }
  const owners = await tx.user.count({ where: { OR: [{ isStaff: true }, { isSuperuser: true }], id: { not: id } } });
  if (owners && !second) throw new SetupError('This TeamFlow has an owner already. Add --second-owner only if there must be another one. Nothing was changed.');

  // Only their own workspace: one they were invited to belongs to somebody else.
  const { organization } = person;
  const seat = organization?.founderId === id && { userId: id, organizationId: organization.id, status: 'active' };
  const { count } = seat ? await tx.membership.updateMany({ where: seat, data: { role: OWNER.role } }) : { count: 0 };
  if (!organization || !count) throw new SetupError(`Account ${id} is not in a workspace it made itself. Nothing was changed.`);
  await tx.organization.update({ where: { id: organization.id }, data: OWNER_WORKSPACE });
  await tx.user.update({ where: { id }, data: OWNER });
  return `${shown(person.email)} is now the owner, with the workspace ${shown(organization.name)}`;
}

/** Turns one account that registered on the site into what `first-admin` makes. Never touches a password. */
export async function makeOwner(db: PrismaClient, terminal: Terminal, args: string[], env: Env): Promise<void> {
  if (args.join(' ') === '--list') return list(db, terminal);
  const [option, id, second, ...more] = args;
  const known = second === undefined || second === '--second-owner';
  if (option !== '--account' || !/^[1-9]\d{0,8}$/.test(id ?? '') || !known || more.length) throw new SetupError(USE);
  terminal.say(await db.$transaction((tx) => promote(tx, Number(id), second !== undefined, env)));
}
