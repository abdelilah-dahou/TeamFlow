import { ForbiddenException } from '@nestjs/common';

/** Rules shared by the agent services. `user` is the signed-in person set by JwtStrategy. */
export function agentOrganizationId(user: any): number {
  if (!user.organizationId)
    throw new ForbiddenException('An organization is required for agent operations');
  return user.organizationId;
}

export function assertMayRunAgents(user: any, action = 'run autonomous agents'): void {
  if (
    !user.isStaff &&
    !user.isSuperuser &&
    !['ceo', 'tech_lead', 'admin'].includes(user.role)
  ) {
    throw new ForbiddenException(`Only Tech Lead, CEO or Admin can ${action}`);
  }
}
