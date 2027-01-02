import { checkFunctionData } from '../../../test/function-data.js';
import { developerBranch, developerCommitMessage, developerPrompt, type DeveloperRole } from './prompts.js';
import { planWork } from './lead.js';

const MARKERS = { material: 'TICKET-0123456789abcdef', request: 'REQUEST-0123456789abcdef' };

const write = (role: DeveloperRole) => (fields: { title: string; description: string }, context: string[]) => {
  const ticket = { id: 7, ...fields };
  return { ...developerPrompt(role, ticket, { context }, MARKERS), branch: developerBranch(role, ticket), commit_message: developerCommitMessage(role, ticket) };
};

checkFunctionData('prompts', { graph_backend: write('backend'), graph_frontend: write('frontend') });

it.each([
  ['Add a JWT login', ['backend']],
  ['A board for the API', ['backend', 'frontend']],
  ['SEO audit', ['seo']],
  ['Write notes', ['backend']],
])('plans "%s" for %j', (title, roles) => {
  expect(planWork({ title, description: '' }).map(({ role }) => role)).toEqual(roles);
});
