import { passwordsAreOn } from '../common/modes.js';
import { clerkProblems, issuerFromPublishableKey } from './clerk-settings.js';
import { requireWayToSignIn } from './password-sign-in.js';
import { refuseWithoutPasswords } from '../setup/first-admin.js';

const key = (text: string, kind = 'test') => `pk_${kind}_${Buffer.from(text).toString('base64')}`;
const clerk = { CLERK_SECRET_KEY: 'sk_test_invented', CLERK_PUBLISHABLE_KEY: key('clerk.example.test$'), CLERK_AUTHORIZED_PARTIES: 'https://web.example.test' };

describe('the setting that switches passwords off', () => {
  it('leaves them on by default, and never lets a mistyped word leave them on', () => {
    for (const value of [undefined, '', ' ', 'on', ' ON ']) expect(passwordsAreOn({ PASSWORD_SIGN_IN: value })).toBe(true);
    for (const value of ['off', ' OFF ', 'false', '0', 'of']) expect(passwordsAreOn({ PASSWORD_SIGN_IN: value })).toBe(false);
  });

  it('needs nothing while passwords are on, and all of Clerk when they are off', () => {
    expect(() => requireWayToSignIn({})).not.toThrow();
    expect(() => requireWayToSignIn({ PASSWORD_SIGN_IN: 'off', ...clerk })).not.toThrow();
    for (const name of Object.keys(clerk)) {
      expect(() => requireWayToSignIn({ PASSWORD_SIGN_IN: 'off', ...clerk, [name]: '' })).toThrow(name);
    }
    expect(() => requireWayToSignIn({ PASSWORD_SIGN_IN: 'off', ...clerk, CLERK_SECRET_KEY: 'sk_live_invented' })).toThrow('the other for production');
    expect(() => requireWayToSignIn({ PASSWORD_SIGN_IN: 'no', ...clerk })).toThrow('must be "on" or "off"');
  });

  it('needs no secret key when the session token carries the claims, and only a clear "on" says so', () => {
    const env = { PASSWORD_SIGN_IN: 'off', ...clerk, CLERK_SECRET_KEY: '' };
    for (const on of ['on', ' ON ']) expect(() => requireWayToSignIn({ ...env, CLERK_SESSION_CLAIMS: on })).not.toThrow();
    for (const off of ['', 'off']) expect(() => requireWayToSignIn({ ...env, CLERK_SESSION_CLAIMS: off })).toThrow('CLERK_SECRET_KEY is not set, and CLERK_SESSION_CLAIMS is not "on"');
    for (const wrong of ['yes', 'true']) expect(() => requireWayToSignIn({ ...env, CLERK_SESSION_CLAIMS: wrong })).toThrow('CLERK_SESSION_CLAIMS must be "on" or "off"');
    for (const name of ['CLERK_PUBLISHABLE_KEY', 'CLERK_AUTHORIZED_PARTIES']) expect(() => requireWayToSignIn({ ...env, CLERK_SESSION_CLAIMS: 'on', [name]: '' })).toThrow(name);
    // A secret key that is there is used, so it must be a right one.
    expect(() => requireWayToSignIn({ ...env, CLERK_SESSION_CLAIMS: 'on', CLERK_SECRET_KEY: 'typed-wrong' })).toThrow('not a Clerk secret key');
  });

  it('makes no first owner with a password nobody could use', () => {
    expect(() => refuseWithoutPasswords({})).not.toThrow();
    expect(() => refuseWithoutPasswords({ PASSWORD_SIGN_IN: 'off' })).toThrow('make-owner');
  });

  it('reads the address of Clerk only from a real publishable key, and repeats no value', () => {
    expect(issuerFromPublishableKey(key('clerk.example.test$', 'live'))).toBe('https://clerk.example.test');
    for (const wrong of ['', 'pk_test_', 'sk_test_abc', key('clerk.example.test'), key('localhost$'), key('a b.test$'), key('x.test/path$'), `${key('clerk.example.test$')}x`, ` ${key('clerk.example.test$')}`]) {
      expect(issuerFromPublishableKey(wrong)).toBe('');
    }
    expect(clerkProblems({ CLERK_SECRET_KEY: 'secret-typed-wrong', CLERK_PUBLISHABLE_KEY: 'key-typed-wrong' }).join()).not.toContain('typed-wrong');
  });
});
