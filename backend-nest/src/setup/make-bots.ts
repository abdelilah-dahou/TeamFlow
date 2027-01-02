import { BOT_KEYS, BOTS } from '../bot-relay/bots.js';
import { newAgent } from '../custom-agents/agent-seat.js';
import { CUSTOM_AGENT_PREFIX } from '../engine/registry/registry.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { canSignIn, isAgent, shown, type Env } from './make-owner.js';
import { SetupError, type Terminal } from './terminal.js';

const USE = 'Use --plan --account <id>, or --account <id> to make them. Nothing was changed.';
const NOTHING = 'Nothing was changed.';

/** The bot never sees this. It counts only if the built-in agents are switched on one day and somebody runs the seat here. */
const INSTRUCTIONS = `This seat stands for the Orca bot of the same name on the owner's computer. Tickets reach the bot with "Send to the bot", and it follows the instructions it has in Orca.
If a language model answers here instead, say first that the bot itself has not seen the ticket. Then answer briefly from the text of the ticket only.`;

type Db = Prisma.TransactionClient;

/** The workspace this account made itself, if it is the owner of this TeamFlow and can sign in. */
async function ownWorkspace(db: Db, id: number, env: Env) {
  const person = await db.user.findUnique({ where: { id }, include: { foundedWorkspaces: true, memberships: true } });
  if (!person) throw new SetupError(`There is no account ${id}. ${NOTHING}`);
  if (isAgent(person) || !person.isStaff) throw new SetupError(`Account ${id} is not the owner of this TeamFlow. Use make-owner first. ${NOTHING}`);
  if (!person.isActive || person.userStatus !== 'active' || !canSignIn(person, env)) throw new SetupError(`Nobody can sign in to account ${id}. ${NOTHING}`);
  // One they were invited to belongs to somebody else, whatever role they have there.
  const own = person.foundedWorkspaces.filter((workspace) =>
    person.memberships.some((seat) => seat.organizationId === workspace.id && seat.role === 'ceo' && seat.status === 'active'));
  if (own.length !== 1) throw new SetupError(`Account ${id} has ${own.length} workspaces it made itself; there must be exactly one. ${NOTHING}`);
  return { email: person.email, workspace: own[0] };
}

async function plan(db: Db, terminal: Terminal, id: number, env: Env) {
  const { email, workspace } = await ownWorkspace(db, id, env);
  const seats = await db.user.findMany({
    where: { organizationId: workspace.id, agentKey: { in: BOT_KEYS } },
    select: { agentKey: true, name: true, isActive: true },
  });
  const present = new Map(seats.map((seat) => [seat.agentKey, seat]));
  terminal.say(`Seats for the Orca bots, in the workspace ${shown(workspace.name)} (number ${workspace.id}) of ${shown(email)}:`);
  for (const { slug, name, title } of BOTS) {
    const seat = present.get(`${CUSTOM_AGENT_PREFIX}${slug}`);
    const state = seat ? `there already${seat.name === name ? '' : ` as ${shown(seat.name)}`}, stays as it is${seat.isActive ? '' : ' (turned off)'}` : 'new';
    terminal.say(`- ${name}: ${state}. ${title}`);
  }
  return { workspace, missing: BOTS.filter(({ slug }) => !present.has(`${CUSTOM_AGENT_PREFIX}${slug}`)) };
}

/** Gives the bots of the fixed list a seat in the owner's own workspace. Seats that are there are never changed. */
export async function makeBots(db: PrismaClient, terminal: Terminal, args: string[], env: Env): Promise<void> {
  const only = args[0] === '--plan';
  const [option, text, ...more] = only ? args.slice(1) : args;
  if (option !== '--account' || !/^[1-9]\d{0,8}$/.test(text ?? '') || more.length) throw new SetupError(USE);
  const id = Number(text);
  const made = await db.$transaction(async (tx) => {
    // Two starts at the same moment would both find a seat missing.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(714003)`;
    const { workspace, missing } = await plan(tx, terminal, id, env);
    if (only) return null;
    for (const { slug, name, title } of missing) {
      const where = { organizationId: workspace.id, creatorId: id, emailDomain: env.AGENT_EMAIL_DOMAIN };
      await tx.customAgent.create({ data: newAgent({ slug, name, title, instructions: INSTRUCTIONS }, where) });
    }
    return missing.length;
  });
  if (made === null) return terminal.say('This was only the plan. Nothing was changed.');
  terminal.say(made ? `${made} seat(s) made.` : 'Every seat is there already. Nothing was changed.');
}

/**
 * The one workspace the relay may work for: made by the owner of this TeamFlow, with seats for bots in it.
 * The command that goes online reads this line.
 */
export async function findBotWorkspace(db: PrismaClient, terminal: Terminal): Promise<void> {
  const found = await db.organization.findMany({
    where: {
      founder: { isStaff: true, isActive: true, agentKey: '' },
      users: { some: { agentKey: { in: BOT_KEYS }, isActive: true, customAgent: { isNot: null } } },
    },
    select: { id: true, founderId: true, memberships: { where: { role: 'ceo', status: 'active' }, select: { userId: true } } },
  });
  const own = found.filter(({ founderId, memberships }) => memberships.some(({ userId }) => userId === founderId));
  if (!own.length) throw new SetupError('The owner has no workspace with seats for the bots yet. Use make-owner, then make-bots.');
  if (own.length > 1) throw new SetupError(`${own.length} workspaces of owners have seats for the bots; the relay works for one only.`);
  terminal.say(`bot workspace: ${own[0].id}`);
}
