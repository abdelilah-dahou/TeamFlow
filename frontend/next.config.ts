import type { NextConfig } from "next";
import { apiAddress, releaseVersion } from "./src/lib/api-address";
import { connectSources } from "./src/lib/browser-connections";

const securityHeaders = [
  {
    key: "X-DNS-Prefetch-Control",
    value: "on",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  {
    key: "Content-Security-Policy",
    value:
      `default-src 'self'; script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://clerk.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://avatars.githubusercontent.com https://img.clerk.com; font-src 'self' data:; connect-src ${connectSources()}; frame-src 'self' https://*.clerk.accounts.dev; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
  },
];

// Lets the outside check see whether the web app and the API come from the same commit.
const versionHeader = { key: "X-Web-Version", value: releaseVersion() };

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    // GitHub account avatars on the settings page.
    remotePatterns: [{ protocol: "https", hostname: "avatars.githubusercontent.com" }],
  },
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [...securityHeaders, versionHeader],
      },
    ];
  },
  async rewrites() {
    const backendUrl = apiAddress();

    return {
      // No page calls these. The scheduler and the bots' computer use the API's own address.
      beforeFiles: ["/api/system/:path*", "/api/agents/bot-relay/:path*"].map((source) => ({
        source,
        destination: "/not-forwarded",
      })),
      afterFiles: [
        {
          source: "/api/:path*",
          destination: `${backendUrl}/api/:path*/`,
        },
        // AI tools connect to TeamFlow at /mcp and read there where to sign in.
        ...["/mcp", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server"].map(
          (source) => ({ source, destination: `${backendUrl}${source}` })
        ),
      ],
    };
  },
};

export default nextConfig;
