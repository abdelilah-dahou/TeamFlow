import type { EngineDeps } from '../deps.js';

/** Moves started work to review. An agent never closes a ticket, and never reopens one. */
export async function handOverForReview(deps: EngineDeps, taskId: number, agentUserId: number): Promise<void> {
  for (const from of ['todo', 'in_progress']) {
    const { count } = await deps.db.task.updateMany({ where: { id: taskId, status: from }, data: { status: 'in_review' } });
    if (!count) continue;
    await deps.db.taskActivity.create({
      data: { taskId, actorId: agentUserId, action: 'status_changed', details: { from, to: 'in_review' } },
    });
    return;
  }
}
