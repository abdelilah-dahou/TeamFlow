import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { EngineDeps } from '../engine/deps.js';
import { isSignedByProvider } from './provider.js';
import { ReportRefusedError } from './report.js';
import { recordReport } from './run-deployment.js';

/** Largest id the database can hold. */
const MAX_ID = 2 ** 31 - 1;

function parseReport(body: Buffer): Record<string, unknown> {
  let report: unknown;
  try {
    report = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body) || '{}');
  } catch {
    report = null;
  }
  if (report === null || typeof report !== 'object' || Array.isArray(report)) {
    throw new BadRequestException({ detail: 'Invalid JSON body.' });
  }
  return report as Record<string, unknown>;
}

/** A provider's report: signature first, before anything about the deployment is said. */
export async function providerCallback(deps: EngineDeps, id: number, body: Buffer, signature: string) {
  if (!isSignedByProvider(deps.env, body, signature)) {
    throw new UnauthorizedException({ detail: 'Invalid signature.' });
  }
  const report = parseReport(body);
  let deployment;
  try {
    deployment = id <= MAX_ID ? await recordReport(deps, id, report) : null;
  } catch (error) {
    if (error instanceof ReportRefusedError) throw new ConflictException({ detail: error.message });
    throw error;
  }
  if (!deployment) throw new NotFoundException({ detail: 'Not found.' });
  return { id: deployment.id, status: deployment.status };
}
