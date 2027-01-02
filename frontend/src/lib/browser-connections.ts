type Env = Record<string, string | undefined>;

function origin(address?: string): string | null {
  try {
    return new URL(address ?? "").origin;
  } catch {
    // Not set, or a path such as /api on the web app itself.
    return null;
  }
}

/** Clerk's publishable key holds the address its scripts talk to: "pk_live_" + base64 of "host$". */
function clerkOrigin(key = ""): string | null {
  const host = Buffer.from(key.split("_")[2] ?? "", "base64").toString().replace(/\$$/, "");
  return /^[a-z0-9.-]+\.[a-z]+$/i.test(host) ? origin(`https://${host}`) : null;
}

// Clerk's check against bots runs on these (clerk.com/docs/guides/secure/best-practices/csp-headers).
const BOT_CHECK = ["https://challenges.cloudflare.com", "https://*.protect.clerk.com"];

/** What the pages may load and where they may send data: this web app, and only what is configured beside it. */
export function contentPolicy(env: Env = process.env): string {
  const clerk = clerkOrigin(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  const withClerk = (...sources: string[]) => (clerk ? sources : []);
  const api = origin(env.NEXT_PUBLIC_API_URL);
  return [
    ["default-src", "'self'"],
    ["script-src", "'self'", "'unsafe-inline'", ...withClerk(clerk!, ...BOT_CHECK)],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:", "https://avatars.githubusercontent.com", "https://img.clerk.com"],
    ["font-src", "'self'", "data:"],
    ["connect-src", "'self'", ...(api ? [api] : []), ...withClerk(clerk!, "https://*.protect.clerk.com:*")],
    ["worker-src", "'self'", ...withClerk("blob:")],
    ["frame-src", "'self'", ...withClerk(...BOT_CHECK)],
    ["frame-ancestors", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["object-src", "'none'"],
  ]
    .map((rule) => rule.join(" "))
    .join("; ");
}
