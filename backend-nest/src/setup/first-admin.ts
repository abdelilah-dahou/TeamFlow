import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterDto } from '../auth/dto/register.dto.js';
import { hashPassword } from '../auth/security.js';
import { isReservedAgentEmail } from '../common/workspace.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { SetupError, type Terminal } from './terminal.js';

/** Names somebody could try. The password is only ever typed, so that no file or list of processes keeps it. */
const PASSWORD_VARIABLES = ['ADMIN_PASSWORD', 'FIRST_ADMIN_PASSWORD', 'DJANGO_SUPERUSER_PASSWORD'];

export function refusePasswordOutsideKeyboard(args: string[], env: Record<string, string | undefined>): void {
  if (args.length) throw new SetupError('This command takes no arguments. It asks for everything, the password too.');
  const set = PASSWORD_VARIABLES.find((name) => env[name]);
  if (set) throw new SetupError(`Remove ${set} from the environment. This command asks for the password.`);
}

async function requireValid(account: RegisterDto): Promise<void> {
  const [problem] = await validate(plainToInstance(RegisterDto, account), { validationError: { target: false, value: false } });
  if (problem) throw new SetupError(`${Object.values(problem.constraints ?? {})[0] ?? 'This value is not accepted'}.`);
}

/**
 * Creates the first person: a workspace, their place in it as owner, and the platform staff
 * rights no web page can give. An existing account is left exactly as it is.
 */
export async function createFirstAdmin(db: PrismaClient, terminal: Terminal): Promise<void> {
  const email = (await terminal.ask('E-mail: ')).toLowerCase();
  if (isReservedAgentEmail(email)) throw new SetupError('This address is reserved for AI agents.');
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return terminal.say('already exists');

  const workspace = await terminal.ask('Workspace name: ');
  if (!workspace || workspace.length > 200) throw new SetupError('The workspace needs a name of 1 to 200 characters.');
  const password = await terminal.askHidden('Password (not shown): ');
  await requireValid({ email, password, organization_name: workspace });
  if ((await terminal.askHidden('The same password again: ')) !== password) {
    throw new SetupError('The two passwords are different. Nothing was created.');
  }

  const hash = await hashPassword(password);
  try {
    await db.$transaction(async (tx) => {
      // The Growth plan, as this command always gave: without Stripe nobody could move the workspace to it.
      // Its agents may use the AI keys from the start; later workspaces wait for platform staff.
      const { id } = await tx.organization.create({ data: { name: workspace, subscriptionTier: 'growth', aiAllowed: true } });
      await tx.user.create({
        data: {
          email,
          password: hash,
          name: email.split('@')[0],
          role: 'ceo',
          isStaff: true,
          organizationId: id,
          memberships: { create: { organizationId: id, role: 'ceo' } },
          foundedWorkspaces: { connect: { id } },
        },
      });
    });
  } catch (error) {
    // Made by a second run of this command a moment ago; nothing of this one was kept.
    if ((error as { code?: string }).code !== 'P2002') throw error;
    return terminal.say('already exists');
  }
  terminal.say('created');
}
