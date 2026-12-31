import { Injectable } from '@nestjs/common';
import { toTrace, TRACE_INCLUDE } from '../agents/runs.service.js';
import type { WorkspaceUser } from '../common/access.js';
import { answerMentions } from '../engine/prompt/launch.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Starts the agents mentioned in a comment that was just saved. */
@Injectable()
export class CommentAgentsService {
  constructor(private prisma: PrismaService) {}

  /** The run as the web app shows it, or null when nothing started. */
  async start(taskId: number, body: string, author: WorkspaceUser) {
    const deps = { db: this.prisma, fetch, env: process.env, now: () => new Date() };
    const run = await answerMentions(deps, { taskId, body, author });
    if (!run) return null;
    return toTrace(await this.prisma.agentExecutionTrace.findUniqueOrThrow({ where: { id: run.id }, include: TRACE_INCLUDE }));
  }
}
