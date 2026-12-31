import { randomBytes } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { requireOrganization, type WorkspaceUser } from '../common/access.js';
import { isManager } from '../common/workspace.js';
import { agentEmail } from '../engine/registry/agent-users.js';
import { CUSTOM_AGENT_PREFIX } from '../engine/registry/registry.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateCustomAgentDto, UpdateCustomAgentDto } from './dto/custom-agent.dto.js';

const MAX_SLUG = 40;
const WITH_USER = { user: true } satisfies Prisma.CustomAgentInclude;
type AgentRow = Prisma.CustomAgentGetPayload<{ include: typeof WITH_USER }>;

const toAgent = ({ user, ...agent }: AgentRow) => ({
  id: agent.id,
  user: user.id,
  name: user.name,
  agent_key: user.agentKey,
  title: agent.title,
  instructions: agent.instructions,
  can_write_code: agent.canWriteCode,
  is_active: user.isActive,
  created_at: agent.createdAt.toISOString(),
  updated_at: agent.updatedAt.toISOString(),
});

/** The name as it stands in the agent's key: "Release Notes!" becomes "release-notes". */
function slugOf(name: string): string {
  const plain = name.normalize('NFKD').replace(/\P{ASCII}/gu, '').toLowerCase();
  const slug = plain.replace(/[^\w\s-]/g, '').trim().replace(/[-\s]+/g, '-').replace(/^[-_]+|[-_]+$/g, '');
  return slug.slice(0, MAX_SLUG).replace(/^-+|-+$/g, '');
}

const nameProblem = (text: string) => new BadRequestException({ name: [text] });

/** The name goes into the model's instructions and the author line of commits. */
function assertPlainName(name: string) {
  if (/[\p{Cc}<>]/u.test(name)) throw nameProblem('Use a plain one-line name.');
}

const bioOf = (title: string) => `Custom AI agent: ${title}`;

/** The AI agents a workspace defines itself. Each has a seat in the team, so tickets can go to it. */
@Injectable()
export class CustomAgentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Instructions steer the model, so the people who may release code write them. */
  private managedWorkspace(user: WorkspaceUser): number {
    const organizationId = requireOrganization(user);
    if (!isManager(user)) throw new ForbiddenException('Only a workspace owner or admin can manage AI agents');
    return organizationId;
  }

  async list(user: WorkspaceUser) {
    const organizationId = this.managedWorkspace(user);
    const agents = await this.prisma.customAgent.findMany({
      where: { user: { organizationId } }, include: WITH_USER, orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
    });
    return agents.map(toAgent);
  }

  async create({ name, title, instructions, can_write_code }: CreateCustomAgentDto, creator: WorkspaceUser) {
    const organizationId = this.managedWorkspace(creator);
    assertPlainName(name);
    const slug = slugOf(name);
    if (!slug) throw nameProblem('Use at least one letter or number.');
    const agentKey = `${CUSTOM_AGENT_PREFIX}${slug}`;
    try {
      const agent = await this.prisma.customAgent.create({
        data: {
          title,
          instructions,
          canWriteCode: can_write_code ?? false,
          createdBy: { connect: { id: creator.id } },
          user: {
            create: {
              agentKey,
              name,
              email: agentEmail(agentKey, organizationId, process.env.AGENT_EMAIL_DOMAIN),
              organization: { connect: { id: organizationId } },
              role: 'member',
              bio: bioOf(title),
              // Starts with "!", so no password can match it.
              password: `!${randomBytes(20).toString('hex')}`,
            },
          },
        },
        include: WITH_USER,
      });
      return toAgent(agent);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw nameProblem('An AI agent with this name already exists.');
      throw error;
    }
  }

  async update(id: number, dto: UpdateCustomAgentDto, user: WorkspaceUser) {
    const organizationId = this.managedWorkspace(user);
    const found = await this.prisma.customAgent.findFirst({ where: { id, user: { organizationId } }, include: WITH_USER });
    if (!found) throw new NotFoundException({ detail: 'No CustomAgent matches the given query.' });
    const name = dto.name ?? found.user.name;
    if (dto.name) assertPlainName(name);
    const isActive = dto.is_active ?? found.user.isActive;
    const agent = await this.prisma.customAgent.update({
      where: { id },
      data: {
        title: dto.title ?? undefined,
        instructions: dto.instructions ?? undefined,
        canWriteCode: dto.can_write_code ?? undefined,
        // The key stays, so earlier work keeps its author.
        user: {
          update: { name, isActive, userStatus: isActive ? 'active' : 'disabled', bio: bioOf(dto.title ?? found.title) },
        },
      },
      include: WITH_USER,
    });
    return toAgent(agent);
  }
}
