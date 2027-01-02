import { HttpException } from '@nestjs/common';
import { RunRefusedError } from '../engine/run-limits.js';

const REFUSAL_STATUS: Record<RunRefusedError['reason'], number> = {
  no_ticket: 404,
  no_repository: 400,
  too_many_runs: 429,
  no_ai_access: 403,
  not_available: 503,
  start_failed: 503,
};

/** The answer to a person whose run was refused; any other error stays as it is. */
export function refusalAnswer(error: unknown): unknown {
  if (!(error instanceof RunRefusedError)) return error;
  return new HttpException({ detail: error.message }, REFUSAL_STATUS[error.reason]);
}
