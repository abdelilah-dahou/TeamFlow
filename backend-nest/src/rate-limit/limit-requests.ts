import {
  applyDecorators,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { countHit, SIGNED_IN_PER_ADDRESS, visitorOf, type Limit } from './rate-limits.js';

type LimitedRequest = Request & { user?: { id: number } };

interface RequestLimits {
  perAddress: Limit;
  /** `of` reads the account from a request that nothing has checked yet. */
  perAccount?: Limit & { of(request: LimitedRequest): unknown };
}

const LIMITS = 'request-limits';

@Injectable()
export class RequestLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { perAddress, perAccount } = this.reflector.get<RequestLimits>(LIMITS, context.getHandler());
    const request = context.switchToHttp().getRequest<LimitedRequest>();
    const response = context.switchToHttp().getResponse<Response>();

    await this.count(response, perAddress, visitorOf(request.ip));
    const account = perAccount?.of(request);
    if (perAccount && (typeof account === 'string' || typeof account === 'number')) {
      await this.count(response, perAccount, String(account).trim().toLowerCase());
    }
    return true;
  }

  private async count(response: Response, limit: Limit, who: string) {
    const wait = await countHit(this.prisma, limit, who);
    if (!wait) return;
    response.setHeader('Retry-After', String(wait));
    const text = `Too many attempts. Try again in ${wait === 1 ? '1 second' : `${wait} seconds`}.`;
    throw new HttpException({ statusCode: HttpStatus.TOO_MANY_REQUESTS, message: text }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Limits a route for all processes together, before its body is checked or a password compared.
 * Guards run from the bottom decorator up: put it above a guard that has to run first.
 */
export const LimitRequests = (limits: RequestLimits) =>
  applyDecorators(SetMetadata(LIMITS, limits), UseGuards(RequestLimitGuard));

/** Limits what one signed-in person may ask for, whatever addresses it comes from. */
export const LimitPerPerson = (limit: Limit) =>
  LimitRequests({ perAddress: SIGNED_IN_PER_ADDRESS, perAccount: { ...limit, of: ({ user }) => user?.id } });
