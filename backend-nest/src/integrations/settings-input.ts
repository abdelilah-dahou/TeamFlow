import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import { looksEncrypted } from '../engine/crypto/integration-secrets.js';

const text = (max: number) =>
  z.string('Not a valid string.').trim().max(max, `Ensure this field has no more than ${max} characters.`);
const channel = text(100).min(1, 'This field may not be blank.').optional();
const flag = z.boolean('Must be a valid boolean.').optional();
/** Goes into a request header, so no spaces, line breaks or other languages. */
const token = text(500)
  .regex(/^[\x21-\x7E]*$/, 'Not a valid token.')
  .refine((value) => !looksEncrypted(value), 'Not a valid token.')
  .optional();

export const gitHubSettings = z.object({
  github_token: token,
  github_org: text(100).optional(),
  default_visibility: z
    .enum(['public', 'private'], { error: ({ input }) => `"${String(input).slice(0, 40)}" is not a valid choice.` })
    .optional(),
  auto_init: flag,
  include_ci_workflow: flag,
  is_enabled: flag,
});

export const gitHubToken = z.object({ github_token: token });

export const slackSettings = z.object({
  // Only Slack itself: any other address would let people make this server call it.
  webhook_url: text(500)
    .regex(/^(https:\/\/hooks\.slack\.com\/[\x21-\x7E]*)?$/, 'Use a valid HTTPS Slack Incoming Webhook URL.')
    .optional(),
  bot_token: token,
  default_channel: channel,
  devops_channel: channel,
  qa_channel: channel,
  seo_channel: channel,
  is_enabled: flag,
  notify_on_ticket_assigned: flag,
  notify_on_deployment: flag,
  notify_on_qa_rejection: flag,
  notify_on_seo_drop: flag,
  notify_on_agent_response: flag,
});

/** Checks the input. The answer lists the texts per field, as the settings page has always received them. */
export function checked<T extends z.ZodObject>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  const { fieldErrors, formErrors } = z.flattenError(result.error);
  throw new HttpException(formErrors.length ? { detail: formErrors[0] } : fieldErrors, 400);
}
