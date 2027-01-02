import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { isRelay, relayWorkspace } from './relay-settings.js';

/** Only the relay's own secret opens a route with this guard; a person's session does not. */
@Injectable()
export class RelayGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { authorization } = context.switchToHttp().getRequest<Request>().headers;
    if (isRelay(authorization, process.env)) return true;
    throw new ForbiddenException({
      detail: "The relay's secret was not accepted, or the relay is turned off in TeamFlow.",
    });
  }
}

/** The workspace the relay works for. Use behind RelayGuard. */
export const RelayWorkspace = createParamDecorator(() => relayWorkspace(process.env));
