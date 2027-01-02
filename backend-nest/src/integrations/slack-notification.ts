import type { SlackIntegration } from '../generated/prisma/client.js';
import type { EngineDeps } from '../engine/deps.js';
import { ownOrigins } from '../billing/redirect-url.js';
import { unlock } from './stored-secret.js';

export interface SlackNotification {
  /** "test" is always sent; people can switch off the others. */
  type: 'test' | 'ticket_assigned' | 'deployment' | 'qa_rejection' | 'seo_drop' | 'agent_response';
  title: string;
  message: string;
  details?: Record<string, string>;
  /** A page of TeamFlow, such as "/settings". */
  page?: string;
}
type Result = { ok: true } | { ok: false; reason: string };

export const savedWebhook = ({ webhookUrl, organizationId }: SlackIntegration, env: EngineDeps['env']) =>
  unlock(webhookUrl, env, { organizationId, field: 'webhook_url' });

/** Per type: the switch, the channel and the colour. Slack needs plain values: these are Carmin's. */
const KINDS = {
  test: { enabled: () => true, channel: 'defaultChannel', color: '#52525b' },
  ticket_assigned: { enabled: (row) => row.notifyOnTicketAssigned, channel: 'defaultChannel', color: '#52525b' },
  deployment: { enabled: (row) => row.notifyOnDeployment, channel: 'devopsChannel', color: '#0f766e' },
  qa_rejection: { enabled: (row) => row.notifyOnQaRejection, channel: 'qaChannel', color: '#d90f1a' },
  seo_drop: { enabled: (row) => row.notifyOnSeoDrop, channel: 'seoChannel', color: '#8a5300' },
  agent_response: { enabled: (row) => row.notifyOnAgentResponse, channel: 'defaultChannel', color: '#1d4ed8' },
} satisfies Record<
  SlackNotification['type'],
  { enabled(row: SlackIntegration): boolean; channel: keyof SlackIntegration; color: string }
>;

/** Text people wrote must not become a Slack command, such as a call to everyone in the channel. */
const plain = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const titleCase = (name: string) => name.replace(/_/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

function blocks({ title, message, details = {}, page }: SlackNotification) {
  const fields = Object.entries(details)
    .slice(0, 6)
    .map(([name, value]) => ({ type: 'mrkdwn', text: `*${titleCase(name)}:*\n\`${plain(value)}\`` }));
  // A button in Slack needs a full address.
  const [origin] = ownOrigins();
  const button = page && origin && {
    type: 'button',
    text: { type: 'plain_text', text: 'View in TeamFlow', emoji: false },
    url: origin + page,
    style: 'primary',
  };
  return [
    // Slack refuses a header longer than 150 characters.
    { type: 'header', text: { type: 'plain_text', text: `TeamFlow Alert · ${title}`.slice(0, 150), emoji: false } },
    { type: 'section', text: { type: 'mrkdwn', text: `*${plain(title)}*\n${plain(message)}` } },
    ...(fields.length ? [{ type: 'section', fields }] : []),
    ...(button ? [{ type: 'actions', elements: [button] }] : []),
  ];
}

/** Slack's error words, such as "no_service", are safe to show. Anything else could be anything. */
const slackError = (status: number, text: string) =>
  /^[a-z_]{1,60}$/.test(text) ? `Slack refused the message: ${text}` : `Slack answered with an error (${status}).`;

/**
 * Sends a message to the workspace's Slack. Never throws, and never tells the address,
 * which is a secret: whoever has it can write in the channel.
 */
export async function sendSlackNotification(
  { db, fetch, env }: Pick<EngineDeps, 'db' | 'fetch' | 'env'>,
  organizationId: number,
  notification: SlackNotification,
): Promise<Result> {
  const row = await db.slackIntegration.findUnique({ where: { organizationId } });
  const address = row?.isEnabled ? savedWebhook(row, env) : '';
  if (!row || !address) return { ok: false, reason: 'No webhook configured' };
  const { enabled, channel, color } = KINDS[notification.type];
  if (!enabled(row)) return { ok: false, reason: 'Event type disabled' };

  try {
    const response = await fetch(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: row[channel],
        username: 'TeamFlow Swarm Bot',
        attachments: [{ color, blocks: blocks(notification) }],
      }),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 200) return { ok: true };
    return { ok: false, reason: slackError(response.status, (await response.text()).trim()) };
  } catch {
    return { ok: false, reason: 'Slack could not be reached.' };
  }
}
