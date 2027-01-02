import { BadRequestException } from '@nestjs/common';
import type { RelayReport } from './handoffs.js';

/** The relay's messages, checked with the same sentences as before: the relay shows them to its owner. */

type Problems = Record<string, string[]>;
interface Rule {
  max: number;
  /** Used when the field is left out. Without it, the field is required. */
  otherwise?: string;
}

function readText(body: Record<string, unknown>, field: string, { max, otherwise }: Rule, problems: Problems): string {
  const problem = (text: string) => {
    problems[field] = [text];
    return '';
  };
  const value = body[field];
  if (value === undefined) return otherwise ?? problem('This field is required.');
  if (value === null) return problem('This field may not be null.');
  if (typeof value !== 'string' && typeof value !== 'number') return problem('Not a valid string.');
  const text = String(value).trim();
  if (!text) return problem('This field may not be blank.');
  if (text.includes('\0')) return problem('Null characters are not allowed.');
  if (Array.from(text).length > max) return problem(`Ensure this field has no more than ${max} characters.`);
  return text;
}

function refuse(problems: Problems) {
  if (Object.keys(problems).length) throw new BadRequestException(problems);
}

export function readRelayId(body: Record<string, unknown>): string {
  const problems: Problems = {};
  const relayId = readText(body, 'relay_id', { max: 64 }, problems);
  refuse(problems);
  return relayId;
}

export function readReport(body: Record<string, unknown>): { relayId: string; report: RelayReport } {
  const problems: Problems = {};
  const relayId = readText(body, 'relay_id', { max: 64 }, problems);
  const { result } = body;
  if (result === undefined) problems.result = ['This field is required.'];
  else if (result !== 'sent' && result !== 'failed' && result !== 'answered') {
    problems.result = [`"${typeof result === 'string' ? result : JSON.stringify(result)}" is not a valid choice.`];
  }
  const error = readText(body, 'error', { max: 1000, otherwise: 'The relay gave no reason.' }, problems);
  const messageId = readText(body, 'message_id', { max: 100, otherwise: '' }, problems);
  const text = readText(body, 'body', { max: 100_000, otherwise: '' }, problems);
  refuse(problems);
  if (result === 'failed') return { relayId, report: { result, error } };
  if (result !== 'answered') return { relayId, report: { result: 'sent' } };
  if (!messageId || !text) refuse({ non_field_errors: ['An answer needs a message_id and a body.'] });
  return { relayId, report: { result, messageId, body: text } };
}
