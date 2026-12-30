import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

/**
 * Lets TeamFlow's own operators through, and nobody else: a workspace's owner or admin is
 * refused. Same rule as Django's IsAdminUser. Use it after JwtAuthGuard, which sets the user.
 */
@Injectable()
export class PlatformStaffGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest().user?.isStaff === true) return true;
    throw new ForbiddenException('Only TeamFlow platform administrators can manage queues');
  }
}
