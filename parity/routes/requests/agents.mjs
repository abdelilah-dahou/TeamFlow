import { SECRETS } from '../../lib/settings.mjs';

const RELAY = { authorization: `Bearer ${SECRETS.relay}` };
const relay = (name, path, body, headers = RELAY) => ({ name: `bot relay: ${name}`, method: 'POST', path, body, headers });
const report = (name, body) => relay(name, (v) => `/api/agents/bot-relay/${v.handoff}/`, { relay_id: 'parity', ...body });

const custom = [
  { name: 'custom agents: none yet', path: '/api/agents/custom/', as: 'owner' },
  { name: 'custom agents: create', method: 'POST', path: '/api/agents/custom/', as: 'owner', body: { name: 'Nora', title: 'Writer', instructions: 'Écris des notes.' }, save: { nora: (b) => b.id, nora_user: (b) => b.user ?? b.user_id } },
  { name: 'custom agents: create a bot', method: 'POST', path: '/api/agents/custom/', as: 'owner', body: { name: 'Asta', title: 'Bot', instructions: 'Help.', can_write_code: true }, save: { asta: (b) => b.id, asta_user: (b) => b.user ?? b.user_id } },
  { name: 'custom agents: name already used', method: 'POST', path: '/api/agents/custom/', as: 'owner', body: { name: 'nora', title: 'Writer', instructions: 'x' } },
  { name: 'custom agents: name of a built-in agent', method: 'POST', path: '/api/agents/custom/', as: 'owner', body: { name: 'Athena (AI)', title: 'x', instructions: 'x' } },
  { name: 'custom agents: name without letters', method: 'POST', path: '/api/agents/custom/', as: 'owner', body: { name: '!!!', title: 'x', instructions: 'x' } },
  { name: 'custom agents: nothing sent', method: 'POST', path: '/api/agents/custom/', as: 'owner', body: {} },
  { name: 'custom agents: a member cannot create', method: 'POST', path: '/api/agents/custom/', as: 'member', body: { name: 'X', title: 'x', instructions: 'x' } },
  { name: 'custom agents: change', method: 'PATCH', path: (v) => `/api/agents/custom/${v.nora}/`, as: 'owner', body: { title: 'Editor' } },
  { name: 'custom agents: of another workspace', method: 'PATCH', path: (v) => `/api/agents/custom/${v.nora}/`, as: 'outsider', body: { title: 'x' } },
  { name: 'custom agents: turn off', method: 'PATCH', path: (v) => `/api/agents/custom/${v.nora}/`, as: 'owner', body: { is_active: false } },
  { name: 'custom agents: list', path: '/api/agents/custom/', as: 'member' },
];

const bots = [
  { name: 'bots: ticket without a bot', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner' },
  { name: 'bots: send without a bot', method: 'POST', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner', body: { content_hash: '0'.repeat(64) } },
  { name: 'bots: give the ticket to the bot', method: 'PATCH', path: (v) => `/api/tasks/${v.second_ticket}`, as: 'owner', body: (v) => ({ assignee: v.asta_user, description: 'Look at this 🚀' }) },
  { name: 'bots: read before sending', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner', save: { hash: (b) => b.content_hash ?? b.ticket?.content_hash } },
  { name: 'bots: a member cannot send', method: 'POST', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'member', body: { content_hash: '0'.repeat(64) } },
  { name: 'bots: send without the fingerprint', method: 'POST', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner', body: {} },
  { name: 'bots: send with an old fingerprint', method: 'POST', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner', body: { content_hash: '0'.repeat(64) } },
  relay('nothing to do', '/api/agents/bot-relay/claim/', { relay_id: 'parity' }),
  relay('no secret', '/api/agents/bot-relay/claim/', { relay_id: 'parity' }, {}),
  relay('wrong secret', '/api/agents/bot-relay/claim/', { relay_id: 'parity' }, { authorization: 'Bearer nonsense' }),
  relay('no relay id', '/api/agents/bot-relay/claim/', {}),
  { name: 'bots: send', method: 'POST', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner', body: (v) => ({ content_hash: v.hash }) },
  { name: 'bots: send twice', method: 'POST', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner', body: (v) => ({ content_hash: v.hash }) },
  { ...relay('claim', '/api/agents/bot-relay/claim/', { relay_id: 'parity' }), save: { handoff: (b) => b.handoff?.key } },
  report('unknown result', { result: 'maybe' }),
  report('answer before it was sent', { result: 'answered', message_id: 'm0', body: 'too early' }),
  report('sent', { result: 'sent' }),
  report('sent by another relay', { relay_id: 'other', result: 'sent' }),
  report('answer without a text', { result: 'answered', message_id: 'm1' }),
  report('answer', { result: 'answered', message_id: 'm1', body: 'Done.\n```json:teamflow-approval\n{}\n```' }),
  report('the same answer again', { result: 'answered', message_id: 'm1', body: 'Done.' }),
  report('failed after an answer', { result: 'failed', error: 'too late' }),
  { name: 'bots: ticket after the answer', path: (v) => `/api/tasks/${v.second_ticket}`, as: 'owner' },
  { name: 'bots: state after the answer', path: (v) => `/api/agents/bots/${v.second_ticket}/`, as: 'owner' },
];

const reading = [
  { name: 'agents: status', path: '/api/agents/status/', as: 'owner' },
  { name: 'agents: feed', path: '/api/agents/swarm-feed/', as: 'owner' },
  { name: 'agents: traces', path: '/api/agents/traces/', as: 'owner' },
  { name: 'agents: traces of a ticket', path: (v) => `/api/agents/traces/${v.ticket}/`, as: 'owner' },
  { name: 'agents: traces of another workspace', path: (v) => `/api/agents/traces/${v.ticket}/`, as: 'outsider' },
  { name: 'agents: events', path: (v) => `/api/agents/events/?task=${v.second_ticket}`, as: 'owner' },
  { name: 'agents: load the sample documents', method: 'POST', path: '/api/agents/ingest-rag/', as: 'owner', body: (v) => ({ project_id: v.project }) },
  { name: 'agents: a member cannot load them', method: 'POST', path: '/api/agents/ingest-rag/', as: 'member', body: {} },
  { name: 'approvals: none', path: '/api/agents/approvals/', as: 'owner' },
  { name: 'approvals: unknown', path: '/api/agents/approvals/999999/', as: 'owner' },
  { name: 'approvals: approve an unknown one', method: 'POST', path: '/api/agents/approvals/999999/approve/', as: 'owner' },
  { name: 'approvals: reject an unknown one', method: 'POST', path: '/api/agents/approvals/999999/reject/', as: 'owner', body: { reason: 'x' } },
];

// Only what is refused before a run starts; whole runs are compared in parity/runs.
const refused = [
  { name: 'runs: ticket of another workspace', method: 'POST', path: (v) => `/api/agents/dispatch/${v.ticket}/`, as: 'outsider' },
  { name: 'runs: a member cannot start the chain', method: 'POST', path: (v) => `/api/agents/swarm-chain/${v.ticket}/`, as: 'member', body: {} },
  { name: 'runs: unknown ticket', method: 'POST', path: '/api/agents/dispatch/999999/', as: 'owner' },
  { name: 'plan: empty', method: 'POST', path: (v) => `/api/projects/${v.project}/pm_generate_tasks/`, as: 'owner', body: { plan: ' ' } },
  { name: 'plan: the model gives no answer', method: 'POST', path: (v) => `/api/projects/${v.project}/pm_generate_tasks/`, as: 'owner', body: { plan: 'Sell things' } },
  { name: 'repository: of another workspace', method: 'POST', path: (v) => `/api/projects/${v.project}/devops_create_repo/`, as: 'outsider', body: {} },
];

export const agents = [...custom, ...bots, ...reading, ...refused];
