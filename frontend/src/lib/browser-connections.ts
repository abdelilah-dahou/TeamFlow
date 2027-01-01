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

/** Where pages may send data: this web app, and the addresses that are configured. */
export function connectSources(env: Env = process.env): string {
  return ["'self'", origin(env.NEXT_PUBLIC_API_URL), clerkOrigin(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)].filter(Boolean).join(" ");
}
