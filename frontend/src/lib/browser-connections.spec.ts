import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { connectSources } from "./browser-connections";

const clerkKey = (host: string) => `pk_live_${Buffer.from(`${host}$`).toString("base64")}`;

describe("where pages may send data", () => {
  it("is only the web app itself when nothing else is configured", () => {
    expect(connectSources({})).toBe("'self'");
    expect(connectSources({ NEXT_PUBLIC_API_URL: "/api", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "" })).toBe("'self'");
  });

  it("adds a separate API and Clerk by their exact origin", () => {
    const env = { NEXT_PUBLIC_API_URL: "https://api.example.com/api", NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: clerkKey("clerk.example.com") };
    expect(connectSources(env)).toBe("'self' https://api.example.com https://clerk.example.com");
  });

  it("ignores a key that does not hold an address", () => {
    for (const key of ["pk_test_nonsense", clerkKey("x; script-src *"), clerkKey("*")]) {
      expect(connectSources({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: key })).toBe("'self'");
    }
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
