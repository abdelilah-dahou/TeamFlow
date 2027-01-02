// Replaces what may differ between two correct runs: ids, dates, durations, tokens, addresses.
// Everything else must be equal.
const ID_KEY = /(^|_)ids?$|[a-z]Id$/;
const ID_KEYS = new Set([
  'project', 'task', 'user', 'author', 'actor', 'assignee', 'created_by', 'recipient', 'organization',
  'owner', 'sender', 'trace', 'triggered_by', 'decided_by', 'deployment', 'members', 'plan_item', 'ticket',
]);
const DURATION_KEY = /^(duration|duration_s|duration_seconds|elapsed_seconds|focused_seconds|response_time_ms|latency_ms|load_time_ms)$/;
const DATE = /\b\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d([.,]\d+)?)?(Z|[+-]\d\d:?\d\d)?(Z)?/g;

const TEXT_RULES = [
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<token>'],
  [DATE, '<date>'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>'],
  // A commit that never reached the fake GitHub.
  [/\b(Commit(?:ted| SHA:)) `[0-9a-f]{7,40}`/g, '$1 `<commit>`'],
  [/\bcs_mock_\w+/g, 'cs_mock_<id>'],
  [/\b(cus_mock_|sub_mock_)\d+/g, '$1<id>'],
  // Session names: "graph-task-12-1a2b3c4d5e", "ticket-12-1767200000", "agy-pm-task-3-1767200000".
  [/\b(devops-repo|bot-handoff)-\d+\b/g, '$1-<id>'],
  [/\b((?:graph|chain|prompt|custom|agy-\w+|approval)-task-)\d+(-[0-9a-f]{10}\b|-\d{10}\b)?/g, '$1<id>'],
  [/\b(TICKET|REQUEST)-[0-9a-f]{16}\b/g, '$1-<marker>'],
  [/(organization-|ticket-|ticket #|Ticket #|Ticket:\*\* #|Task: #|#)\d+\b/g, '$1<id>'],
  [/(\/(?:projects|tasks|deployments|tickets|approvals|traces|users)\/)\d+/g, '$1<id>'],
  [/(generated_projects\/|`)\d+_(?=[a-z0-9])/g, '$1<id>_'],
  [/\b(Approval|Deployment|approval) #?\d+\b/g, '$1 <id>'],
  [/\b\d+(\.\d+)?s\b/g, '<duration>'],
  // Counts the digits of ids in the reply. The reply itself is compared in its comment.
  [/(response ready \()\d+( chars\))/g, '$1<length>$2'],
];

/** `aliases` are exact texts to replace first: [[address or commit, label], ...]. */
export function normaliseText(text, aliases = []) {
  let out = text;
  for (const [value, label] of aliases) out = out.replaceAll(value, label);
  for (const [pattern, label] of TEXT_RULES) out = out.replace(pattern, label);
  const today = new Date().toISOString().slice(0, 10);
  return out.replaceAll(today, '<today>');
}

export function normalise(value, aliases = [], key = '') {
  if (Array.isArray(value)) return value.map((item) => normalise(item, aliases, key));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((name) => [normaliseText(name, aliases), normalise(value[name], aliases, name)]),
    );
  }
  if (typeof value === 'string') {
    if ((ID_KEY.test(key) || ID_KEYS.has(key)) && /^(\d+|c[a-z0-9]{24})$/.test(value)) return '<id>';
    return normaliseText(value, aliases);
  }
  if (typeof value === 'number') {
    if (ID_KEY.test(key) || ID_KEYS.has(key)) return '<id>';
    if (DURATION_KEY.test(key)) return '<duration>';
  }
  return value;
}
