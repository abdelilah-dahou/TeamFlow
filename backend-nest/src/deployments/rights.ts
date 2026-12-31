import type { WorkspaceUser } from '../common/access.js';

/** Who may start a deployment, on the page and with an order in a comment. */
export const mayDeploy = (user: WorkspaceUser): boolean =>
  Boolean(user.isStaff || user.isSuperuser || ['ceo', 'tech_lead', 'admin', 'devops'].includes(user.role));
