import { Injectable, NotFoundException } from '@nestjs/common';
import { aiIsForAll } from '../common/modes.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** More are found by searching. */
const SHOWN = 100;
const FIELDS = {
  id: true,
  name: true,
  createdAt: true,
  aiAllowed: true,
  founder: { select: { email: true } },
  _count: { select: { memberships: { where: { status: 'active' } } } },
} satisfies Prisma.OrganizationSelect;

const toRow = (row: Prisma.OrganizationGetPayload<{ select: typeof FIELDS }>) => ({
  id: row.id,
  name: row.name,
  founder: row.founder?.email ?? null,
  members: row._count.memberships,
  created_at: row.createdAt.toISOString(),
  ai_allowed: row.aiAllowed,
});

@Injectable()
export class PlatformService {
  constructor(private readonly prisma: PrismaService) {}

  async list(search: string) {
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.OrganizationWhereInput = search
      ? { OR: [{ name: contains }, { memberships: { some: { status: 'active', user: { email: contains } } } }] }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.organization.count({ where }),
      this.prisma.organization.findMany({ where, select: FIELDS, orderBy: { id: 'desc' }, take: SHOWN }),
    ]);
    return { ai_access: aiIsForAll(process.env) ? 'all' : 'approved', total, workspaces: rows.map(toRow) };
  }

  /** Runs at work may end; the next start asks again. */
  async setAiAccess(id: number, aiAllowed: boolean) {
    const { count } = await this.prisma.organization.updateMany({ where: { id }, data: { aiAllowed } });
    if (!count) throw new NotFoundException('Workspace not found');
    return toRow(await this.prisma.organization.findUniqueOrThrow({ where: { id }, select: FIELDS }));
  }
}
