import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type RefreshTokenStatus = 'active' | 'revoked' | 'unknown';

/**
 * Sign-in sessions, one row per refresh token in `auth_refresh_session`.
 *
 * - Only a SHA-256 fingerprint is stored, never the token.
 * - A rotated token keeps its row, so presenting it again is detectable reuse.
 * - Logout and password changes delete rows, so old tokens are simply unknown.
 */
@Injectable()
export class RefreshTokenStore {
  constructor(private readonly prisma: PrismaService) {}

  async record(jti: string, userId: number, token: string, expiresAt: Date): Promise<void> {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.prisma.refreshSession.create({ data: { jti, userId, tokenHash, expiresAt } });
  }

  async status(jti: string): Promise<RefreshTokenStatus> {
    const session = await this.prisma.refreshSession.findFirst({
      where: { jti, expiresAt: { gt: new Date() } },
      select: { rotatedAt: true },
    });
    if (!session) return 'unknown';
    return session.rotatedAt ? 'revoked' : 'active';
  }

  /** Mark a refresh token as used. Returns true only for the call that consumed it. */
  async rotate(jti: string): Promise<boolean> {
    const { count } = await this.prisma.refreshSession.updateMany({
      where: { jti, rotatedAt: null },
      data: { rotatedAt: new Date() },
    });
    return count > 0;
  }

  /** End one session (logout). */
  async endSession(jti: string): Promise<void> {
    await this.prisma.refreshSession.deleteMany({ where: { jti } });
  }

  /** End every session of a user (password change, detected token theft, an account that changes hands: then in the same transaction). */
  async endAllSessions(userId: number, db: Pick<PrismaService, 'refreshSession'> | Prisma.TransactionClient = this.prisma): Promise<void> {
    await db.refreshSession.deleteMany({ where: { userId } });
  }
}
