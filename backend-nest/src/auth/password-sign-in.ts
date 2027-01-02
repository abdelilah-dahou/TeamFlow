import { ForbiddenException, Injectable, UseGuards, type CanActivate } from '@nestjs/common';
import { passwordsAreOn } from '../common/modes.js';
import { clerkProblems } from './clerk-settings.js';

type Env = Record<string, string | undefined>;

@Injectable()
class PasswordSignInGuard implements CanActivate {
  canActivate(): boolean {
    if (passwordsAreOn(process.env)) return true;
    throw new ForbiddenException('Only Clerk is accepted on this TeamFlow. Use Clerk to make an account and to sign in.');
  }
}

/** For every route that takes or sets a password, and for every other way in beside Clerk. Put it lowest, so that it answers before anything is read or counted. */
export const NeedsPasswords = () => UseGuards(PasswordSignInGuard);

/** Whether a session of this person counts. With passwords off, one that began without Clerk ends at once. */
export const mayHoldSession = (user: { clerkId?: string | null }) => passwordsAreOn(process.env) || Boolean(user.clerkId);

/** Stops the start when nobody could sign in, or when the setting is mistyped. */
export function requireWayToSignIn(env: Env): void {
  if (!['', 'on', 'off'].includes(env.PASSWORD_SIGN_IN?.trim().toLowerCase() ?? '')) throw new Error('PASSWORD_SIGN_IN must be "on" or "off"');
  const problems = passwordsAreOn(env) ? [] : clerkProblems(env);
  if (problems.length) throw new Error(`PASSWORD_SIGN_IN is off, so Clerk must be set completely: ${problems.join('; ')}`);
}
