import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EngineDeps } from '../engine/deps.js';
import { activeModel } from '../engine/model/providers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ListDeadLettersDto } from './dto/queues.dto.js';
import { collectFailedRuns, RUN_QUEUE, toDeadLetter } from './failed-runs.js';
import { NotRunAgainError, runAgain, startTestFailure } from './run-again.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Each start takes a few database calls; the rest stays pending for the next click. */
const REPLAY_AT_ONCE = 100;

/** The background work of every workspace: what runs now, and what failed. */
@Injectable()
export class QueuesService {
  constructor(private readonly prisma: PrismaService) {}

  private deps(): EngineDeps {
    return { db: this.prisma, fetch, env: process.env, now: () => new Date() };
  }

  /** Whether an agent could start now, and why not. */
  private async runState(deps: EngineDeps) {
    if (deps.env.AGENT_RUNS_ENABLED === 'false') return { available: false, message: 'Agent runs are turned off.' };
    const model = await activeModel(deps);
    if (!model) return { available: false, message: 'No language model answers, so agent runs are refused.' };
    return { available: true, message: `Agents answer with ${model}.` };
  }

  async metrics() {
    const deps = this.deps();
    await collectFailedRuns(deps);
    const { deadLetter, agentExecutionTrace } = this.prisma;
    const lastDay = { gte: new Date(deps.now().getTime() - DAY_MS) };
    const [state, byStatus, running, started] = await Promise.all([
      this.runState(deps),
      deadLetter.groupBy({ by: ['status'], _count: true }),
      agentExecutionTrace.groupBy({ by: ['kind'], where: { status: 'running' }, _count: true, orderBy: { kind: 'asc' } }),
      agentExecutionTrace.count({ where: { createdAt: lastDay } }),
    ]);
    const count = (status: string) => byStatus.find((group) => group.status === status)?._count ?? 0;
    const kinds = running.map(({ kind, _count }) => ({ kind, running: _count }));
    return {
      runs: { ...state, running: kinds.reduce((sum, kind) => sum + kind.running, 0), started_24h: started, kinds },
      dlq_summary: {
        total: byStatus.reduce((sum, group) => sum + group._count, 0),
        pending: count('pending'),
        replayed: count('replayed'),
        purged: count('purged'),
      },
      timestamp: deps.now().toISOString(),
    };
  }

  async list({ status, limit = 50 }: ListDeadLettersDto) {
    await collectFailedRuns(this.deps());
    const where = status ? { status } : {};
    const [rows, count] = await Promise.all([
      this.prisma.deadLetter.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit }),
      this.prisma.deadLetter.count({ where }),
    ]);
    return { results: rows.map(toDeadLetter), count };
  }

  private async find(id: number) {
    const row = await this.prisma.deadLetter.findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ detail: 'Dead letter message not found.' });
    return row;
  }

  async detail(id: number) {
    return toDeadLetter(await this.find(id));
  }

  async replay(id: number) {
    try {
      const runId = await runAgain(this.deps(), await this.find(id));
      return { success: true, message_id: id, replayed_task_id: runId, queue: RUN_QUEUE };
    } catch (error) {
      if (error instanceof NotRunAgainError) throw new BadRequestException({ success: false, error: error.message });
      throw error;
    }
  }

  /** Oldest first. One that is refused stays pending and does not stop the others. */
  async replayAll() {
    const deps = this.deps();
    await collectFailedRuns(deps);
    const pending = await this.prisma.deadLetter.findMany({ where: { status: 'pending' }, orderBy: { id: 'asc' }, take: REPLAY_AT_ONCE });
    const errors: string[] = [];
    for (const failure of pending) {
      try {
        await runAgain(deps, failure);
      } catch (error) {
        if (!(error instanceof NotRunAgainError)) throw error;
        errors.push(`ID ${failure.id}: ${error.message}`);
      }
    }
    return { total_pending: pending.length, replayed_count: pending.length - errors.length, errors };
  }

  async purgeAll() {
    await collectFailedRuns(this.deps());
    const { count } = await this.prisma.deadLetter.updateMany({ where: { status: 'pending' }, data: { status: 'purged' } });
    return { db_records_purged: count };
  }

  async simulateFailure(message = 'Triggered test failure') {
    return { message: 'Test failure started', task_id: await startTestFailure(message) };
  }
}
