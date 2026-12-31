import type { Env } from '../github/settings.js';

const wholeNumber = (value: string | undefined, fallback: number) => {
  const number = Number(value?.trim() || NaN);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

export function verificationSettings(env: Env) {
  return {
    /** "none" turns it off. Docker, the other choice of the Python version, is gone. */
    isOff: env.AGENT_VERIFY_EXECUTOR?.trim() === 'none',
    timeoutMs: wholeNumber(env.AGENT_VERIFY_TIMEOUT, 420) * 1000,
    outputLimit: wholeNumber(env.AGENT_VERIFY_OUTPUT_LIMIT, 20_000),
  };
}
