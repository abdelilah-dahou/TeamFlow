import { cut, withoutNul } from '../engine/safety/text-safety.js';
import type { Deployment } from '../generated/prisma/client.js';

/** What the database holds and what a report may change. */
export type DeploymentState = Pick<Deployment, 'id' | 'status' | 'commitSha' | 'logs' | 'startedAt'>;
export type DeploymentChange = Partial<Pick<Deployment, 'status' | 'commitSha' | 'logs' | 'finishedAt' | 'durationSeconds'>>;

const FINISHED = ['success', 'failed', 'rolled_back', 'cancelled'];
const REPORTABLE = ['in_progress', ...FINISHED];

/** The report is understood but cannot be applied: HTTP 409, which tells a provider not to repeat it. */
export class ReportRefusedError extends Error {}

export const isFinished = (status: string) => FINISHED.includes(status);

export const logLine = (now: Date, message: string) =>
  `[${now.toISOString().slice(0, 19).replace('T', ' ')}Z] ${message}\n`;

/** null counts as left out; anything that is not a text is kept as JSON. */
function field(report: Record<string, unknown>, name: string): string {
  const value = report[name] ?? '';
  return withoutNul(typeof value === 'string' ? value : JSON.stringify(value)).trim();
}

const quoted = (text: string) =>
  `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t')}'`;

/** Whether the log already holds exactly this text, followed by the line of an "in progress" report. */
function isLogged(log: string, text: string): boolean {
  const reported = /^\[[^\]\n]*\] Provider reported status 'in_progress'\.\n/;
  for (let at = log.indexOf(text); at >= 0; at = log.indexOf(text, at + 1)) {
    const atLineStart = at === 0 || log[at - 1] === '\n';
    if (atLineStart && reported.test(log.slice(at + text.length, at + text.length + 80))) return true;
    if (at >= log.length) break;
  }
  return false;
}

/**
 * What a signed report changes; null when it was applied before. No table keeps received
 * reports, so the rules are: a finished deployment never changes, and a repeated "in progress"
 * adds nothing.
 */
export function applyReport(before: DeploymentState, report: Record<string, unknown>, now: Date): DeploymentChange | null {
  const status = field(report, 'status');
  if (!REPORTABLE.includes(status)) throw new ReportRefusedError(`Unsupported deployment status: ${quoted(cut(status, 200))}`);
  // The signature covers only the body, so this is what ties a report to one deployment.
  const about = field(report, 'deployment_id');
  if (!about) throw new ReportRefusedError('The report must name its deployment: deployment_id is missing.');
  if (about !== String(before.id)) throw new ReportRefusedError('This report is about another deployment.');
  if (isFinished(before.status)) throw new ReportRefusedError('Deployment already reached a final status.');

  const commitSha = cut(field(report, 'commit_sha'), 40) || before.commitSha;
  const logs = cut(field(report, 'logs'), 20_000);
  const text = logs && `${logs}\n`;
  if (status === before.status && commitSha === before.commitSha && isLogged(before.logs, text)) return null;

  const change = { status, commitSha, logs: `${before.logs}${text}${logLine(now, `Provider reported status '${status}'.`)}` };
  if (!isFinished(status)) return change;
  const seconds = Math.trunc((now.getTime() - before.startedAt.getTime()) / 1000);
  return { ...change, finishedAt: now, durationSeconds: Math.max(0, seconds) };
}
