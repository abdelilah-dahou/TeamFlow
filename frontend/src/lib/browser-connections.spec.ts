import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { contentPolicy } from "./browser-connections";

/** The sources of one rule in the policy. */
const rule = (name: string, env: Record<string, string | undefined>) =>
  contentPolicy(env).split("; ").find((part) => part.startsWith(`${name} `))?.slice(name.length + 1);
const connectSources = (env: Record<string, string | undefined>) => rule("connect-src", env);
const clerkKey = (host: string) => `pk_live_${Buffer.from(`${host}$`).toString("base64")}`;

describe("where pages may send data", () => {
  it("is only the web app itself when nothing else is configured", () => {
    expect(connectSources({})).toBe("'self'");
    expect(connectSources({ NEXT_PUBLIC_API_URL: "/api", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "" })).toBe("'self'");
  });

  it("adds a separate API and Clerk by their exact origin", () => {
    const env = { NEXT_PUBLIC_API_URL: "https://api.example.com/api", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: clerkKey("clerk.example.com") };
    expect(connectSources(env)).toBe("'self' https://api.example.com https://clerk.example.com https://*.protect.clerk.com:*");
  });

  it("ignores a key that does not hold an address", () => {
    for (const key of ["pk_test_nonsense", clerkKey("x; script-src *"), clerkKey("*")]) {
      expect(connectSources({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: key })).toBe("'self'");
    }
  });

  it("lets Clerk's scripts in only with a key, and only from its own address", () => {
    const withClerk = { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: clerkKey("clerk.example.com") };
    const botCheck = "https://challenges.cloudflare.com https://*.protect.clerk.com";
    expect(rule("script-src", withClerk)).toBe(`'self' 'unsafe-inline' https://clerk.example.com ${botCheck}`);
    expect(rule("frame-src", withClerk)).toBe(`'self' ${botCheck}`);
    expect(rule("worker-src", withClerk)).toBe("'self' blob:");
    expect(rule("script-src", {})).toBe("'self' 'unsafe-inline'");
    expect(rule("frame-src", {})).toBe("'self'");
    expect(contentPolicy(withClerk)).not.toMatch(/unsafe-eval|accounts\.dev/);
  });

  it("is what the pages are sent", async () => {
    const [{ headers }] = await nextConfig.headers!();
    const policy = headers.find(({ key }) => key === "Content-Security-Policy")!.value;
    expect(policy).toContain("; connect-src 'self';");
  });
});

describe("the forward to the API", () => {
  it("does not pass on the clean-up and the bots' relay", async () => {
    const rewrites = await nextConfig.rewrites!();
    if (Array.isArray(rewrites)) throw new Error("Refused paths must be matched before the forward");
    expect(rewrites.beforeFiles).toEqual(
      ["/api/system/:path*", "/api/agents/bot-relay/:path*"].map((source) => ({ source, destination: "/not-forwarded" }))
    );
    expect(rewrites.afterFiles?.[0].source).toBe("/api/:path*");
  });
});
