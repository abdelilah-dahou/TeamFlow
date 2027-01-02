type Env = Record<string, string | undefined>;

const is = (value: string | undefined, word: string) => value?.trim().toLowerCase() === word;

/** "open": anybody may make an account. Anything else, also nothing, means by invitation link only. */
export const registrationIsOpen = (env: Env) => is(env.REGISTRATION_MODE, 'open');

/** "all": every workspace may use the AI keys. Anything else means only those platform staff allowed. */
export const aiIsForAll = (env: Env) => is(env.AI_ACCESS_MODE, 'all');

/** Empty or "on": people may sign in with a password. Anything else means with Clerk only. */
export const passwordsAreOn = (env: Env) => !env.PASSWORD_SIGN_IN?.trim() || is(env.PASSWORD_SIGN_IN, 'on');
