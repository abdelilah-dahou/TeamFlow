// The one place TeamFlow may go online. The commands refuse every other Vercel team or project and
// every other Supabase project, so this file is the only way to change where things go.
// Nothing here is secret.
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The one version of Vercel's command line we tried. */
export const VERCEL_CLI = 'vercel@69.12.0';
const SUPABASE_PROJECT = 'mghwveazjsjnomyycdlg';

export const TARGET = {
  team: 'asta-builds-projects',
  projects: {
    api: { name: 'teamflow-api', rootDirectory: 'backend-nest', framework: null },
    web: { name: 'teamflow', rootDirectory: 'frontend', framework: 'nextjs' },
  },
  region: 'cdg1',
  nodeVersion: '22.x',
  supabase: {
    project: SUPABASE_PROJECT,
    url: `https://${SUPABASE_PROJECT}.supabase.co`,
    dashboard: `https://supabase.com/dashboard/project/${SUPABASE_PROJECT}`,
  },
  // The pooler finds the project by the name after the dot.
  database: { host: 'aws-0-eu-west-3.pooler.supabase.com', ownerPort: 5432, appPort: 6543, name: 'postgres', userSuffix: `.${SUPABASE_PROJECT}` },
  // ".invalid" is reserved for ever (RFC 2606): nobody can register it, receive its mail, or claim on
  // GitHub that the agents' commits are theirs.
  agentEmailDomain: 'agents.teamflow.invalid',
  /** Agents may never write to TeamFlow's own code. */
  protectedRepositories: 'Asta-Builds/TeamFlow,abdelilah-dahou/TeamFlow',
  /** Made earlier, only read: the two database passwords and the certificate. */
  secretsFolder: join(homedir(), '.teamflow-secrets'),
  /** Made by these commands: the settings files and the list of what they made. */
  folder: join(homedir(), '.teamflow-online'),
};
