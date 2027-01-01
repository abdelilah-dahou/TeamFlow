import { randomUUID } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { requireSecret } from '../auth/security.js';

/**
 * Authenticated calls from NestJS to the Django execution service
 * (agents, git provisioning, deployments). Django re-checks the caller's
 * role and tenant using the short-lived token issued here.
 */

export function pythonServiceUrl(): string {
  return (process.env.PYTHON_AI_SERVICE_URL || '').replace(/\/+$/, '');
}

/**
 * Features still in the Django service are moved to NestJS one by one. Without that service
 * the ones left answer 503 with this text, before anything is started or recorded.
 */
export function requirePythonServiceUrl(): string {
  const url = pythonServiceUrl();
  if (!url) {
    throw new ServiceUnavailableException('This feature is not available in this version of TeamFlow yet.');
  }
  return url;
}

export function bridgeHeaders(user: { id: number }): Record<string, string> {
  const token = new JwtService().sign(
    { user_id: user.id, token_type: 'access', jti: randomUUID() },
    {
      secret: requireSecret('PYTHON_AI_JWT_SECRET'),
      algorithm: 'HS256',
      expiresIn: '60s',
    },
  );
  return { Authorization: `Bearer ${token}` };
}
