import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EngineDeps } from '../engine/deps.js';
import { cut, withoutNul } from '../engine/safety/text-safety.js';
import { wholeNumber } from '../engine/whole-number.js';

/**
 * TeamFlow does not build or host generated apps. A deployment is handed to an outside deploy
 * hook, and TeamFlow records only what that provider reports.
 *
 * DEPLOY_HOOK_URL_DEV, _STAGING, _PRODUCTION   address per environment; empty means not configured
 * DEPLOY_HOOK_WORKSPACE_ID                     the one workspace that may use them; without it none may
 * DEPLOY_HOOK_SECRET                           signs requests to the hook and reports coming back
 * DEPLOY_CALLBACK_BASE_URL                     public address of this API, for those reports
 * DEPLOY_HOOK_TIMEOUT_SECONDS                  15 when empty
 */
type Env = EngineDeps['env'];

export const SIGNATURE_HEADER = 'X-TeamFlow-Signature';

export class DeploymentNotConfiguredError extends Error {}

export interface HookAnswer {
  accepted: boolean;
  /** 0 when there was no answer. */
  status: number;
  detail: string;
}

const read = (env: Env, name: string) => (env[name] ?? '').trim();

/** The hook is one for the whole platform, so it serves one workspace; null when none is named. */
export function hookWorkspace(env: Env): number | null {
  return wholeNumber(env.DEPLOY_HOOK_WORKSPACE_ID, 0) || null;
}

export function hookUrlFor(env: Env, environment: string, organizationId: number | null): string {
  const url = read(env, `DEPLOY_HOOK_URL_${environment.toUpperCase()}`);
  if (!url) {
    throw new DeploymentNotConfiguredError(`No deployment provider is configured for the '${environment}' environment.`);
  }
  if (env.NODE_ENV === 'production' && !read(env, 'DEPLOY_HOOK_SECRET')) {
    throw new DeploymentNotConfiguredError('Deployments need DEPLOY_HOOK_SECRET, which is not configured.');
  }
  if (organizationId === null || hookWorkspace(env) !== organizationId) {
    throw new DeploymentNotConfiguredError('The deployment provider of this installation is not set up for this workspace.');
  }
  return url;
}

function sign(env: Env, body: string | Buffer): string {
  return `sha256=${createHmac('sha256', read(env, 'DEPLOY_HOOK_SECRET')).update(body).digest('hex')}`;
}

/** Checks a report against the exact bytes received. Without a secret, no signature is right. */
export function isSignedByProvider(env: Env, body: Buffer, signature: string): boolean {
  if (!read(env, 'DEPLOY_HOOK_SECRET')) return false;
  const right = Buffer.from(sign(env, body));
  const given = Buffer.from(signature.trim());
  return right.length === given.length && timingSafeEqual(right, given);
}

export function callbackUrlFor(env: Env, deploymentId: number): string {
  const base = read(env, 'DEPLOY_CALLBACK_BASE_URL').replace(/\/+$/, '');
  return base && `${base}/api/deployments/${deploymentId}/provider_callback/`;
}

/** Keys in order and only ASCII, the exact text providers have received so far. */
function canonicalJson(values: Record<string, string | number>): string {
  const sorted = Object.fromEntries(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));
  return JSON.stringify(sorted).replace(/[\u007f-\uffff]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export async function callHook(
  { env, fetch }: Pick<EngineDeps, 'env' | 'fetch'>,
  url: string,
  payload: Record<string, string | number>,
): Promise<HookAnswer> {
  const body = canonicalJson(payload);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'User-Agent': 'TeamFlow-Deployments/1.0' };
  if (read(env, 'DEPLOY_HOOK_SECRET')) headers[SIGNATURE_HEADER] = sign(env, body);
  const seconds = Number(read(env, 'DEPLOY_HOOK_TIMEOUT_SECONDS')) || 15;
  try {
    // "manual": a signed request is never passed on to the address a redirect names.
    const signal = AbortSignal.timeout(seconds * 1000);
    const response = await fetch(url, { method: 'POST', body, headers, redirect: 'manual', signal });
    // The status has decided already, so a text that breaks off changes nothing.
    const text = await response.text().catch(() => '');
    return { accepted: response.ok, status: response.status, detail: cut(withoutNul(text).trim(), 500) };
  } catch (error) {
    const reason = (error as Error).name === 'TimeoutError' ? 'Timeout' : 'ConnectionError';
    console.warn(`Deploy hook request failed for deployment ${payload.deployment_id}: ${reason}`);
    return { accepted: false, status: 0, detail: `Deploy hook unreachable: ${reason}` };
  }
}
