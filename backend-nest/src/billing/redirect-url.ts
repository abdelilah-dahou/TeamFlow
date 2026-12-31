/** The addresses of this application, as in "https://app.example.com". */
export function ownOrigins(): string[] {
  return (process.env.CORS_ALLOWED_ORIGINS || process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
}

/**
 * What is wrong with an address people return to after paying, or null.
 * Compares the text itself: a parser would repair odd addresses that a browser then reads differently.
 */
export function redirectProblem(url: unknown): 'not-absolute' | 'elsewhere' | null {
  const origin = typeof url === 'string' && /^\s*(https?:\/\/[^/?#]+)/i.exec(url)?.[1];
  if (!origin) return 'not-absolute';
  return ownOrigins().includes(origin.toLowerCase()) ? null : 'elsewhere';
}

export const withQuery = (url: string, query: string) => `${url}${url.includes('?') ? '&' : '?'}${query}`;
