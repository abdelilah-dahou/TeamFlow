import type { EngineDeps } from '../engine/deps.js';
import { askAgainForLostReleases } from '../engine/release/ask-again.js';
import { failStaleRuns } from '../engine/run-launcher.js';

/**
 * Removes what has run out and ends runs whose worker is gone. Nothing here is needed for
 * a correct answer: every reader checks the times itself. Safe to repeat at any moment.
 */
export async function dailyCleanup(deps: EngineDeps) {
  const past = { lt: deps.now() };
  const limits = await deps.db.rateLimitBucket.deleteMany({ where: { resetsAt: past } });
  const sessions = await deps.db.refreshSession.deleteMany({ where: { expiresAt: past } });
  return {
    rate_limits: limits.count,
    sessions: sessions.count,
    stuck_runs: await failStaleRuns(deps),
    lost_releases: await askAgainForLostReleases(deps),
  };
}
