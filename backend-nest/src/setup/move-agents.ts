import { readAgentFile, sameName, writeAgentFile, type FileAgent } from './agent-file.js';
import type { ApiAgent, TeamFlowApi } from './teamflow-api.js';
import { confirmed, SetupError, type Terminal } from './terminal.js';

const AGENTS = '/agents/custom/';

export async function exportAgents(api: TeamFlowApi, terminal: Terminal, file: string): Promise<void> {
  const agents = await api.get<ApiAgent[]>(AGENTS);
  if (!agents.length) throw new SetupError('This workspace has no custom agents.');
  writeAgentFile(file, agents);
  terminal.say(`${agents.length} agent(s) saved. Delete the file after the import: it can hold private details.`);
}

interface Change {
  wanted: FileAgent;
  present?: ApiAgent;
  /** Only what is different. */
  fields: Partial<FileAgent>;
}

function compare(wanted: FileAgent, present: ApiAgent | undefined): Change {
  const names = ['title', 'instructions', 'can_write_code', 'is_active'] as const;
  const now = present ?? { can_write_code: false, is_active: true, title: undefined, instructions: undefined };
  return { wanted, present, fields: Object.fromEntries(names.filter((name) => now[name] !== wanted[name]).map((name) => [name, wanted[name]])) };
}

function describe({ wanted, present, fields }: Change): string {
  const changed = Object.keys(fields);
  const action = !present ? 'new' : changed.length ? `changes: ${changed.join(', ')}` : 'no change';
  const code = wanted.can_write_code ? 'writes code' : 'text only';
  return `- ${wanted.name} (${wanted.title}): ${action}; ${code}; ${wanted.is_active ? 'on' : 'off'}; ${wanted.instructions.length} characters of instructions`;
}

async function apply(api: TeamFlowApi, { wanted, present, fields }: Change): Promise<void> {
  if (present) {
    await api.patch(`${AGENTS}${present.id}/`, fields);
    return;
  }
  const { name, title, instructions } = wanted;
  const { id } = await api.post<ApiAgent>(AGENTS, { name, title, instructions, can_write_code: fields.can_write_code ?? false });
  if (!wanted.is_active) await api.patch(`${AGENTS}${id}/`, { is_active: false });
}

/** Creates or updates agents by name, through the API, so every rule of the settings page applies here too. */
export async function importAgents(api: TeamFlowApi, terminal: Terminal, file: string): Promise<void> {
  const wanted = readAgentFile(file);
  const present = new Map((await api.get<ApiAgent[]>(AGENTS)).map((agent) => [sameName(agent.name), agent]));
  const changes = wanted.map((agent) => compare(agent, present.get(sameName(agent.name))));

  terminal.say(`${changes.map(describe).join('\n')}\n`);
  const open = changes.filter((change) => !change.present || Object.keys(change.fields).length);
  if (!open.length) return terminal.say('Everything is already there. Nothing was changed.');
  if (!(await confirmed(terminal, `Import ${open.length} agent(s)?`))) throw new SetupError('Nothing was changed.');

  const coders = open.filter(({ fields }) => fields.can_write_code);
  if (coders.length) {
    const names = coders.map((change) => change.wanted.name).join(', ');
    if (!(await confirmed(terminal, `Let these agents write files to your repositories: ${names}?`))) {
      for (const { fields } of coders) delete fields.can_write_code;
      terminal.say('They are imported without that right.');
    }
  }
  let done = 0;
  try {
    for (const change of open) {
      if (!change.present || Object.keys(change.fields).length) await apply(api, change);
      done += 1;
    }
  } catch (error) {
    const reason = error instanceof SetupError ? error.message : 'Unexpected answer.';
    throw new SetupError(`Stopped at "${open[done].wanted.name}": ${reason} ${done} agent(s) were imported. Run the command again after fixing it.`);
  }
  terminal.say(`${done} agent(s) imported.`);
}
