import {
  Injectable,
  ForbiddenException,
  Optional,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword, requireSecret } from './security.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { KeycloakDto } from './dto/keycloak.dto.js';
import { KeycloakService } from './keycloak.service.js';
import { ClerkDto } from './dto/clerk.dto.js';
import { mayHoldSession } from './password-sign-in.js';
import { ClerkService } from './clerk.service.js';
import { RefreshTokenStore } from './refresh-token.store.js';
import { LogoutDto } from './dto/logout.dto.js';
import { foundAccount } from '../common/found-workspace.js';
import { aiIsForAll, registrationIsOpen } from '../common/modes.js';
import { joinByLink } from './invitation-link.js';
import {
  ensureActiveWorkspace,
  isReservedAgentEmail,
  hasUsablePassword,
  personalWorkspaceName,
} from '../common/workspace.js';

const BY_INVITATION =
  'New accounts need an invitation link. Ask the owner or an admin of a workspace to invite you; they copy the link on their team page.';

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface TokenPair {
  access: string;
  refresh: string;
}

@Injectable()
export class AuthService {
  private readonly tokenStore: RefreshTokenStore;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    @Optional() private keycloakService?: KeycloakService,
    @Optional() private clerkService?: ClerkService,
    @Optional() tokenStore?: RefreshTokenStore,
  ) {
    this.tokenStore = tokenStore ?? new RefreshTokenStore(prisma);
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    if (isReservedAgentEmail(email)) {
      throw new BadRequestException('This email address is reserved for AI agent seats');
    }
    const { invitation } = dto;
    if (!invitation) await this.assertMayRegister(email);

    const password = await hashPassword(dto.password);
    const user = await this.prisma.$transaction((tx) => {
      if (invitation) return joinByLink(tx, { code: invitation, email, password, name: dto.name }, new Date());
      const workspace = dto.organization_name?.trim() || personalWorkspaceName(dto.name, email);
      return foundAccount(tx, { email, password, name: dto.name || email.split('@')[0] }, workspace);
    });

    const tokens = await this.generateTokens(user.id, user.email, user.role);
    const serializedUser = await this.serializeUser(user.id);

    return {
      ...tokens,
      user: serializedUser,
    };
  }

  /** Without an invitation link. By invitation only, the answer is the same for every address. */
  private async assertMayRegister(email: string) {
    if (!registrationIsOpen(process.env)) throw new ForbiddenException(BY_INVITATION);
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('User with this email already exists');
    }
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: { organization: true },
    });

    // AI agent seats never sign in.
    if (!user || user.agentKey) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (
      !user.isActive ||
      !(await verifyPassword(dto.password, user.password))
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const active = await this.prisma.$transaction((tx) => ensureActiveWorkspace(tx, user));
    const tokens = await this.generateTokens(active.id, active.email, active.role);
    const serializedUser = await this.serializeUser(active.id);

    return {
      ...tokens,
      user: serializedUser,
    };
  }

  /**
   * Rotate a refresh token. Each refresh token works once; presenting a used or
   * revoked token is treated as theft and revokes every session of the user.
   */
  async refresh(dto: RefreshDto): Promise<TokenPair> {
    let payload: any;
    try {
      payload = this.jwtService.verify(dto.refresh, {
        secret: requireSecret('JWT_REFRESH_SECRET'),
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    const userId = payload.user_id ?? payload.sub;
    if (payload.token_type !== 'refresh' || !payload.jti || !Number.isSafeInteger(userId)) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const status = await this.tokenStore.status(payload.jti);
    if (status === 'unknown') {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (status === 'revoked' || !(await this.tokenStore.rotate(payload.jti))) {
      await this.tokenStore.endAllSessions(userId);
      throw new UnauthorizedException('Refresh token reuse detected; all sessions were signed out');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive || user.agentKey || !mayHoldSession(user)) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const tokens = await this.generateTokens(user.id, user.email, user.role);
    // The old row stays when a token is used. If it is gone, every session was ended at this very moment, so this one ends too.
    if ((await this.tokenStore.status(payload.jti)) === 'unknown') {
      await this.tokenStore.endSession(this.jwtService.decode<{ jti: string }>(tokens.refresh).jti);
      throw new UnauthorizedException('Invalid refresh token');
    }
    return tokens;
  }

  /** Revoke the caller's current session and, when supplied, the given refresh token. */
  async logout(user: { id: number; sessionJti?: string }, dto?: LogoutDto) {
    if (user.sessionJti) {
      await this.tokenStore.endSession(user.sessionJti);
    }
    if (dto?.refresh) {
      try {
        const payload: any = this.jwtService.verify(dto.refresh, {
          secret: requireSecret('JWT_REFRESH_SECRET'),
          algorithms: ['HS256'],
          ignoreExpiration: true,
        });
        const owner = payload.user_id ?? payload.sub;
        if (payload.token_type === 'refresh' && payload.jti && owner === user.id) {
          await this.tokenStore.endSession(payload.jti);
        }
      } catch {
        // An invalid refresh token cannot grant access, so there is nothing to revoke.
      }
    }
    return { detail: 'Successfully logged out.' };
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    if (
      !user.isActive ||
      !(await verifyPassword(dto.old_password, user.password))
    ) {
      throw new BadRequestException('Incorrect old password');
    }

    const newHash = await hashPassword(dto.new_password);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: newHash },
    });

    // Every existing session ends; the caller continues with a fresh session.
    await this.tokenStore.endAllSessions(userId);
    const tokens = await this.generateTokens(user.id, user.email, user.role);
    return { message: 'Password updated successfully', ...tokens };
  }

  async serializeUser(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        organization: true,
        assignedTasks: {
          select: { status: true },
        },
      },
    });

    if (!user) return null;

    const openCount = user.assignedTasks.filter(
      (t) => t.status !== 'done',
    ).length;
    const closedCount = user.assignedTasks.filter(
      (t) => t.status === 'done',
    ).length;

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      agent_key: user.agentKey,
      is_ai_agent: Boolean(user.agentKey),
      user_status: user.userStatus,
      avatar_url: user.avatarUrl,
      bio: user.bio,
      is_active: user.isActive,
      is_staff: user.isStaff,
      date_joined: user.dateJoined.toISOString(),
      organization: user.organizationId,
      organization_name: user.organization?.name,
      organization_tier: user.organization?.subscriptionTier ?? 'starter',
      organization_status: user.organization?.subscriptionStatus ?? 'active',
      organization_ai_allowed: aiIsForAll(process.env) || Boolean(user.organization?.aiAllowed),
      open_tasks_count: openCount,
      closed_tasks_count: closedCount,
    };
  }

  /**
   * Issue a new session. The refresh token is registered so it can be rotated
   * and revoked; the access token carries the session id (`sid`) so revoking
   * the session also invalidates its access tokens.
   */
  async generateTokens(userId: number, email: string, role: string): Promise<TokenPair> {
    const payload = { user_id: userId, sub: userId, email, role };
    const sessionJti = randomUUID();
    const access = this.jwtService.sign(
      { ...payload, token_type: 'access', jti: randomUUID(), sid: sessionJti },
      {
        secret: requireSecret('JWT_SECRET'),
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        algorithm: 'HS256',
      },
    );
    const refresh = this.jwtService.sign(
      { ...payload, token_type: 'refresh', jti: sessionJti },
      {
        secret: requireSecret('JWT_REFRESH_SECRET'),
        expiresIn: REFRESH_TOKEN_TTL_SECONDS,
        algorithm: 'HS256',
      },
    );
    await this.tokenStore.record(
      sessionJti,
      userId,
      refresh,
      new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    );

    return { access, refresh };
  }

  async keycloakLogin(dto: KeycloakDto) {
    if (!this.keycloakService) {
      throw new UnauthorizedException('Keycloak service is not configured');
    }

    let token = dto.token || dto.access_token || dto.id_token;

    if (dto.code && !token) {
      if (!dto.redirect_uri) {
        throw new BadRequestException(
          'redirect_uri is required when exchanging a Keycloak authorization code',
        );
      }
      token = await this.keycloakService.exchangeCodeForToken(dto.code, dto.redirect_uri);
    }

    if (!token) {
      throw new UnauthorizedException(
        'A verified Keycloak token or authorization code is required',
      );
    }

    const claims = await this.keycloakService.verifyKeycloakToken(token);
    const email = claims.email!.toLowerCase();
    const name = claims.name || claims.given_name || email.split('@')[0];

    const user = await this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({ where: { email } });
      if (existingUser && (existingUser.agentKey || !existingUser.isActive)) {
        throw new UnauthorizedException('This account cannot sign in');
      }
      if (!existingUser && isReservedAgentEmail(email)) {
        throw new UnauthorizedException('This email address is reserved for AI agent seats');
      }

      if (!existingUser) {
        if (!registrationIsOpen(process.env)) throw new ForbiddenException(BY_INVITATION);
        const password = `!sso_keycloak_${randomUUID()}`;
        return foundAccount(tx, { email, password, name }, personalWorkspaceName(name, email));
      }

      // As for Clerk: whoever set the old password may not be the person the address belongs to.
      if (!existingUser.password.startsWith('!sso_')) {
        const password = `!sso_keycloak_${randomUUID()}`;
        await tx.user.update({ where: { id: existingUser.id }, data: { password } });
        await this.tokenStore.endAllSessions(existingUser.id, tx);
      }
      // Roles belong to a workspace and change on its members page; the token's roles say nothing about them.
      return ensureActiveWorkspace(tx, existingUser);
    });

    const tokens = await this.generateTokens(user.id, user.email, user.role);
    const serializedUser = await this.serializeUser(user.id);

    return {
      ...tokens,
      user: serializedUser,
    };
  }

  async clerkLogin(dto: ClerkDto) {
    if (!this.clerkService) {
      throw new UnauthorizedException('Clerk service is not configured');
    }

    const verified = await this.clerkService.verifyClerkSession(dto);
    const clerkId = verified.clerk_id;
    const email = verified.email.toLowerCase();
    const name = verified.name || email.split('@')[0];
    const avatarUrl = verified.avatar_url || '';

    const settle = () => this.prisma.$transaction(async (tx) => {
      const refuse = (account: { isActive: boolean; agentKey: string }) => {
        if (account.agentKey) {
          throw new UnauthorizedException('AI agent seats cannot sign in');
        }
        if (!account.isActive) {
          throw new UnauthorizedException('This account is disabled');
        }
      };

      const linked = await tx.user.findUnique({ where: { clerkId } });
      if (linked) {
        refuse(linked);
        return ensureActiveWorkspace(tx, linked);
      }

      const existing = await tx.user.findUnique({ where: { email } });
      if (existing) {
        refuse(existing);
        // An invited or pre-existing account is linked to its verified Clerk identity.
        if (existing.clerkId && existing.clerkId !== clerkId) {
          throw new UnauthorizedException(
            'This TeamFlow account is linked to a different Clerk identity',
          );
        }
        const revokePassword = !existing.clerkId && hasUsablePassword(existing.password);
        const linkedUser = await tx.user.update({
          where: { id: existing.id },
          data: {
            clerkId,
            ...(existing.avatarUrl || !avatarUrl ? {} : { avatarUrl }),
            // A placeholder created by an invitation takes the person's own name.
            ...(existing.userStatus === 'pending' && verified.name ? { name: verified.name } : {}),
            ...(revokePassword ? { password: `!sso_clerk_${randomUUID()}` } : {}),
          },
        });
        // After the change above, which makes a session that is being renewed right now wait.
        if (revokePassword) await this.tokenStore.endAllSessions(existing.id, tx);
        return ensureActiveWorkspace(tx, linkedUser);
      }

      if (isReservedAgentEmail(email)) {
        throw new UnauthorizedException('This email address is reserved for AI agent seats');
      }
      if (!registrationIsOpen(process.env)) throw new ForbiddenException(BY_INVITATION);
      const password = `!sso_clerk_${randomUUID()}`;
      return foundAccount(tx, { email, clerkId, password, name, avatarUrl }, personalWorkspaceName(name, email));
    });
    // Clerk signs a person in on all their tabs at once. The tab that came second finds the account the first one made.
    const user = await settle().catch((error) => {
      if (error?.code !== 'P2002') throw error;
      return settle();
    });

    const tokens = await this.generateTokens(user.id, user.email, user.role);
    const serializedUser = await this.serializeUser(user.id);

    return {
      ...tokens,
      user: serializedUser,
    };
  }
}
