/** What people may call each agent, besides its key, its name and its address. */
const NAMES: Record<string, string[]> = {
  pm: ['pm', 'project_manager', 'projectmanager', 'scrum_master', 'athena', 'agent', 'ai'],
  tech_lead: ['lead', 'tech_lead', 'architect', 'sarah', 'sarah_jenkins'],
  backend_core: ['backend', 'backend_core', 'backend1', 'backend-1', 'marcus', 'marcus_aurelius'],
  backend_integrations: ['backend2', 'backend-2', 'backend_integrations', 'integrations', 'caesar', 'julius'],
  frontend_app: ['frontend', 'frontend_app', 'frontend1', 'frontend-1', 'cleopatra', 'cleo'],
  frontend_design_system: ['frontend2', 'frontend-2', 'frontend_design_system', 'design_system', 'components', 'alexander'],
  qa: ['qa', 'tester', 'testing', 'alan', 'turing', 'alan_turing'],
  devops: ['devops', 'infra', 'release', 'docker', 'joan', 'joan_of_arc'],
  designer: ['design', 'designer', 'ui', 'ux', 'leonardo', 'davinci'],
  seo: ['seo', 'ada', 'lovelace', 'ada_lovelace'],
};

export const AGENT_ALIASES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(NAMES).flatMap(([key, names]) => names.map((name) => [name, key])),
);
