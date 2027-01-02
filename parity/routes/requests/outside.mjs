import { SECRETS } from '../../lib/settings.mjs';
import { SIGNATURES } from '../../lib/client.mjs';

const PAGE = 'http://web.test/settings';
const settings = (provider, action = '') => `/api/integrations/${provider}/${action}`;

const integrations = [
  { name: 'GitHub: not connected', path: settings('github'), as: 'owner' },
  { name: 'GitHub: a member cannot look', path: settings('github'), as: 'member' },
  { name: 'GitHub: test without a token', method: 'POST', path: settings('github', 'test/'), as: 'owner', body: {} },
  { name: 'GitHub: test a wrong token', method: 'POST', path: settings('github', 'test/'), as: 'owner', body: { github_token: 'parity-wrong' } },
  { name: 'GitHub: connect', method: 'POST', path: settings('github', 'connect/'), as: 'owner', body: { github_token: 'parity-token', default_visibility: 'private' } },
  { name: 'GitHub: unknown visibility', method: 'POST', path: settings('github', 'connect/'), as: 'owner', body: { default_visibility: 'secret' } },
  { name: 'GitHub: connected, the token is not shown', path: settings('github'), as: 'owner' },
  { name: 'GitHub: test', method: 'POST', path: settings('github', 'test/'), as: 'owner', body: {} },
  { name: 'GitHub: another workspace sees nothing', path: settings('github'), as: 'outsider' },
  { name: 'Slack: not connected', path: settings('slack'), as: 'owner' },
  { name: 'Slack: test without an address', method: 'POST', path: settings('slack', 'test/'), as: 'owner', body: {} },
  { name: 'Slack: address of someone else', method: 'POST', path: settings('slack', 'connect/'), as: 'owner', body: { webhook_url: 'https://evil.test/x' } },
  { name: 'Slack: connect', method: 'POST', path: settings('slack', 'connect/'), as: 'owner', body: { bot_token: 'parity-slack-token', default_channel: '#parity' } },
  { name: 'Slack: point the webhook at the fake Slack', sql: (v) => `UPDATE integrations_slackintegration SET webhook_url = '${v.fakes}/slack'` },
  { name: 'Slack: test', method: 'POST', path: settings('slack', 'test/'), as: 'owner', body: {} },
  { name: 'unknown service', path: settings('jira'), as: 'owner' },
];

const challenge = JSON.stringify({ type: 'url_verification', challenge: 'parity' });
const slackEvent = (name, raw, headers) => ({ name: `Slack events: ${name}`, method: 'POST', path: '/api/integrations/slack/events/', raw, headers, via: 'django' });
const slackEvents = [
  slackEvent('address check', challenge, () => SIGNATURES.slack(challenge, SECRETS.slack)),
  slackEvent('something happened', '{"event":{"type":"message"}}', () => SIGNATURES.slack('{"event":{"type":"message"}}', SECRETS.slack)),
  slackEvent('wrong signature', challenge, () => SIGNATURES.slack(challenge, 'other')),
  slackEvent('not signed', challenge, {}),
  slackEvent('an hour old', challenge, () => SIGNATURES.slack(challenge, SECRETS.slack, Math.floor(Date.now() / 1000) - 3600)),
];

// Django ignored the deployment_id in a report; the new version requires it.
const report = (name, news, { deployment = 'deployment', sign, secret = SECRETS.deployment } = {}) => {
  const raw = (v) => (typeof news === 'string' ? news : JSON.stringify({ ...news, deployment_id: v[deployment] }));
  return {
    name: `deployment report: ${name}`, method: 'POST', path: (v) => `/api/deployments/${v[deployment]}/provider_callback/`,
    raw, headers: (v) => SIGNATURES.deployment(sign ?? raw(v), secret), via: 'django',
  };
};
const success = { status: 'success', logs: 'déployé 🚀', commit_sha: 'a'.repeat(40) };
const deployments = [
  { name: 'deployments: none', path: '/api/deployments', as: 'owner' },
  { name: 'deployments: a member cannot start one', method: 'POST', path: '/api/deployments/', as: 'member', body: (v) => ({ project: v.project }) },
  { name: 'deployments: environment without a provider', method: 'POST', path: '/api/deployments/', as: 'owner', body: (v) => ({ project: v.project, environment: 'production' }) },
  { name: 'deployments: unknown environment', method: 'POST', path: '/api/deployments/', as: 'owner', body: (v) => ({ project: v.project, environment: 'moon' }) },
  { name: 'deployments: project of another workspace', method: 'POST', path: '/api/deployments/', as: 'owner', body: (v) => ({ project: v.foreign }) },
  { name: 'deployments: start', method: 'POST', path: '/api/deployments/', as: 'owner', body: (v) => ({ project: v.project, environment: 'staging', branch: 'main' }), save: { deployment: (b) => b.id } },
  { name: 'deployments: one', path: (v) => `/api/deployments/${v.deployment}`, as: 'member' },
  { name: 'deployments: of another workspace', path: (v) => `/api/deployments/${v.deployment}`, as: 'outsider' },
  { name: 'deployments: roll back one that is not finished', method: 'POST', path: (v) => `/api/deployments/${v.deployment}/rollback/`, as: 'owner' },
  report('wrong secret', success, { secret: 'other' }),
  report('signature of another text', success, { sign: '{}' }),
  report('not JSON', 'hello'),
  report('unknown status', { status: 'exploded' }),
  report('in progress', { status: 'in_progress', logs: 'building' }),
  report('success', success),
  report('the same again', success),
  { name: 'deployments: finished', path: (v) => `/api/deployments/${v.deployment}`, as: 'owner' },
  { name: 'deployments: roll back', method: 'POST', path: (v) => `/api/deployments/${v.deployment}/rollback/`, as: 'owner', save: { rollback: (b) => b.id } },
  report('failure', { status: 'failed' }, { deployment: 'rollback' }),
  { name: 'deployments: list', path: (v) => `/api/deployments?project=${v.project}&status=failed`, as: 'owner' },
  { name: 'deployments: notifications', path: '/api/notifications', as: 'owner' },
];

const event = (type, object) => (v) => JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object: typeof object === 'function' ? object(v) : object } });
const stripe = (name, raw, secret = SECRETS.stripe) => ({
  name: `Stripe: ${name}`, method: 'POST', path: '/api/billing/webhook/', raw, headers: (v) => SIGNATURES.stripe(raw(v), secret), via: 'django',
});
const paid = event('checkout.session.completed', (v) => ({ customer: 'cus_1', subscription: 'sub_1', metadata: { org_id: String(v.workspace), tier: 'enterprise' } }));
const billing = [
  { name: 'billing: plans', path: '/api/billing/plans', as: 'owner' },
  { name: 'billing: buy', method: 'POST', path: '/api/billing/create-checkout-session', as: 'owner', body: { tier: 'growth', success_url: PAGE, cancel_url: PAGE } },
  { name: 'billing: buy an unknown plan', method: 'POST', path: '/api/billing/create-checkout-session', as: 'owner', body: { tier: 'gold', success_url: PAGE, cancel_url: PAGE } },
  { name: 'billing: buy without addresses', method: 'POST', path: '/api/billing/create-checkout-session', as: 'owner', body: { tier: 'growth' } },
  { name: 'billing: buy and return elsewhere', method: 'POST', path: '/api/billing/create-checkout-session', as: 'owner', body: { tier: 'growth', success_url: 'https://evil.test/', cancel_url: PAGE } },
  { name: 'billing: a member cannot buy', method: 'POST', path: '/api/billing/create-checkout-session', as: 'member', body: { tier: 'growth', success_url: PAGE, cancel_url: PAGE } },
  { name: 'billing: portal', method: 'POST', path: '/api/billing/customer-portal/', as: 'owner', body: { return_url: PAGE } },
  { name: 'billing: portal and return elsewhere', method: 'POST', path: '/api/billing/customer-portal/', as: 'owner', body: { return_url: 'https://evil.test/' } },
  { name: 'billing: confirm in test mode', method: 'POST', path: '/api/billing/mock-confirm', as: 'owner', body: { tier: 'growth' } },
  stripe('paid', paid),
  { name: 'Stripe: workspace after paying', path: '/api/organizations/current', as: 'owner' },
  stripe('paid, the same again', paid),
  stripe('payment is late', event('customer.subscription.updated', { id: 'sub_1', status: 'past_due' })),
  stripe('wrong signature', event('customer.subscription.deleted', { id: 'sub_1' }), 'other'),
  { name: 'Stripe: workspace after a late payment', path: '/api/organizations/current', as: 'owner' },
  stripe('subscription ended', event('customer.subscription.deleted', { id: 'sub_1' })),
  { name: 'Stripe: workspace after the end', path: '/api/organizations/current', as: 'owner' },
];

const FINISHED_AUDIT = (v) => `INSERT INTO seo_seoaudit (url, score, performance_score, seo_score, mobile_score, load_time_ms, issues, metrics, organization_id, created_at)
  VALUES ('https://shop.example.test/', 71, 80, 65, 70, 420, '[{"type":"warning","message":"No meta description é"},{"type":"error","message":"No title"}]', '{"title":""}', ${v.workspace}, now()) RETURNING id`;
const audits = [
  { name: 'SEO: none', path: '/api/seo/audits', as: 'owner' },
  { name: 'SEO: check a page', method: 'POST', path: '/api/seo/audits', as: 'owner', body: (v) => ({ url: `${v.fakes}/site` }) },
  { name: 'SEO: a finished check (only public addresses can be checked, so by SQL)', sql: FINISHED_AUDIT, save: { audit: true } },
  { name: 'SEO: list', path: '/api/seo/audits', as: 'owner' },
  { name: 'SEO: not an address', method: 'POST', path: '/api/seo/audits', as: 'owner', body: { url: 'nonsense' } },
  { name: 'SEO: a member cannot check', method: 'POST', path: '/api/seo/audits', as: 'member', body: (v) => ({ url: `${v.fakes}/site` }) },
  { name: 'SEO: one', path: (v) => `/api/seo/audits/${v.audit}`, as: 'owner' },
  { name: 'SEO: of another workspace', path: (v) => `/api/seo/audits/${v.audit}`, as: 'outsider' },
  { name: 'SEO: make a ticket', method: 'POST', path: (v) => `/api/seo/audits/${v.audit}/create-task`, as: 'owner', body: (v) => ({ project_id: v.project, issue_index: 0 }) },
];

// The new table no longer has the two RabbitMQ columns.
const FAILED_TASK = (v) => `INSERT INTO queues_deadlettermessage
  (task_id, task_name, queue_name, ${v.reference ? 'routing_key, exchange, ' : ''}payload, args, kwargs, exception_class, exception_message, traceback, status, retry_count, created_at, updated_at)
  VALUES ('parity-1', 'parity.nothing', 'agent-runs', ${v.reference ? "'tasks', 'teamflow', " : ''}'{}', '[]', '{}', 'ValueError', 'broken é', '', 'pending', 3, now(), now())`;
const queues = [
  { name: 'queues: not for a workspace owner', path: '/api/queues/metrics/', as: 'owner' },
  { name: 'queues: make the outsider platform staff', sql: "UPDATE accounts_user SET is_staff = true WHERE email = 'outsider@example.test'" },
  { name: 'queues: a failed task', sql: FAILED_TASK },
  { name: 'queues: numbers', path: '/api/queues/metrics/', as: 'outsider' },
  { name: 'queues: failed tasks', path: '/api/queues/dlq/?status=pending&limit=5', as: 'outsider', save: { failed: (b) => (b.results ?? b.messages ?? b)[0]?.id } },
  { name: 'queues: one failed task', path: (v) => `/api/queues/dlq/${v.failed}/`, as: 'outsider' },
  { name: 'queues: unknown failed task', path: '/api/queues/dlq/999999/', as: 'outsider' },
  { name: 'queues: discard all', method: 'POST', path: '/api/queues/dlq/purge-all/', as: 'outsider', body: {} },
  { name: 'queues: nothing to run again', method: 'POST', path: '/api/queues/dlq/replay-all/', as: 'outsider', body: {} },
];

const goodbye = [
  { name: 'workspace: a member leaves', method: 'POST', path: (v) => `/api/organizations/${v.workspace}/leave`, as: 'member', session: 'member' },
  { name: 'sign out', method: 'POST', path: '/api/auth/logout', as: 'owner', body: {} },
  { name: 'after signing out', path: '/api/auth/me', as: 'owner' },
];

export const outside = [...integrations, ...slackEvents, ...deployments, ...billing, ...audits, ...queues, ...goodbye];
