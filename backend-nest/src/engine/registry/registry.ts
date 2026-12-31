import { AGENT_ALIASES } from './aliases.js';
import { AGENT_SEATS, type AgentSeat } from './seats.js';

const SEATS = new Map(AGENT_SEATS.map((seat) => [seat.key, seat]));
const DEFAULT_SEAT = 'pm';

/** Agents a workspace created itself have an agentKey that starts with this. No built-in one does. */
export const CUSTOM_AGENT_PREFIX = 'custom-';

function displayNames(seat: AgentSeat): string[] {
  const name = seat.name.toLowerCase().replace('(ai)', '').trim();
  return [name, name.replaceAll(' ', '_')];
}

/** The seat for a key, another name of it, its address or its display name; otherwise the project manager. */
export function resolveAgentKey(value: string | null | undefined): string {
  const wanted = (value ?? '').trim().toLowerCase();
  if (SEATS.has(wanted)) return wanted;
  if (Object.hasOwn(AGENT_ALIASES, wanted)) return AGENT_ALIASES[wanted];
  const seat = AGENT_SEATS.find((one) => [one.emailLocal, ...displayNames(one)].includes(wanted));
  return seat?.key ?? DEFAULT_SEAT;
}

/** The seat, with what its model is told about itself. */
export function agentSpec(value: string): AgentSeat & { systemInstructions: string } {
  const seat = SEATS.get(resolveAgentKey(value))!;
  return {
    ...seat,
    systemInstructions:
      `You are ${seat.name}, TeamFlow's ${seat.title}. ` +
      `Your specialty is: ${seat.specialty} ` +
      `Persona & Tone: ${seat.personaVoice} ` +
      'Report only work that was actually performed, surface blockers clearly, ' +
      'speak like a collaborative, high-caliber senior human software engineer, ' +
      'and engage conversationally with both teammates and executive leadership.',
  };
}

/** The agents as the status page lists them. */
export function agentRoster(modelReady: boolean) {
  return AGENT_SEATS.map(({ key, role, name, title }) => ({
    key,
    role,
    name,
    title,
    engine: 'Google Antigravity SDK',
    status: modelReady ? 'ready' : 'offline',
  }));
}

/** The agent behind a key, another name, or the address of its account in a workspace. */
export function agentKeyFromIdentifier(identifier: string | null | undefined): string {
  const wanted = (identifier || DEFAULT_SEAT).trim().toLowerCase();
  const local = wanted.split('@')[0].split('+')[0];
  if (wanted.startsWith(CUSTOM_AGENT_PREFIX)) return local;
  return AGENT_SEATS.find(({ emailLocal }) => emailLocal === local)?.key ?? resolveAgentKey(wanted);
}
