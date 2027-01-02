import { ForbiddenException, Injectable, UseGuards, type CanActivate } from '@nestjs/common';
import { passwordsAreOn } from '../common/modes.js';
import { clerkProblems } from './clerk-settings.js';

type Env = Record<string, string | undefined>;

@Injectable()
class PasswordSignInGuard implements CanActivate {
  canActivate(): boolean {
    if (passwordsAreOn(process.env)) return true;
    throw new ForbiddenException('Passwords are switched off on this TeamFlow. Use Clerk to make an account and to sign in.');
  }
}

/** For every route that takes or sets a password. Put it lowest, so that it answers before anything is read or counted. */
export const NeedsPasswords = () => UseGuards(PasswordSignInGuard);

/** Stops the start when nobody could sign in, or when the setting is mistyped. */
export function requireWayToSignIn(env: Env): void {
  if (!['', 'on', 'off'].includes(env.PASSWORD_SIGN_IN?.trim().toLowerCase() ?? '')) throw new Error('PASSWORD_SIGN_IN must be "on" or "off"');
  const problems = passwordsAreOn(env) ? [] : clerkProblems(env);
  if (problems.length) throw new Error(`PASSWORD_SIGN_IN is off, so Clerk must be set completely: ${problems.join('; ')}`);
}
