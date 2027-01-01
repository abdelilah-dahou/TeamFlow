import { describe, expect, it } from "vitest";
import { apiAddress, releaseVersion } from "./api-address";

const related = JSON.stringify([
  { project: { id: "prj_1", name: "api" }, production: { alias: "api.example.com" }, preview: { branch: "api-git-x.example.com" } },
]);

describe("apiAddress", () => {
  it("uses the configured address, without its last slash", () => {
    expect(apiAddress({ VERCEL: "1", INTERNAL_API_URL: "https://api.example.com/" })).toBe("https://api.example.com");
  });

  it("sends a preview to the API preview of its branch, never to the configured address", () => {
    const env = { VERCEL: "1", VERCEL_ENV: "preview", VERCEL_RELATED_PROJECTS: related, INTERNAL_API_URL: "https://api.example.com" };
    expect(apiAddress(env)).toBe("https://api-git-x.example.com");
  });

  it("does not use the related project in production", () => {
    const env = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_RELATED_PROJECTS: related, INTERNAL_API_URL: "https://live.example.com" };
    expect(apiAddress(env)).toBe("https://live.example.com");
  });

  it("stops an online build without an address, and uses this computer otherwise", () => {
    expect(() => apiAddress({ VERCEL: "1" })).toThrow("INTERNAL_API_URL");
    expect(apiAddress({})).toBe("http://localhost:8001");
  });
});

describe("releaseVersion", () => {
  it("prefers the deploy command's commit and is short", () => {
    expect(releaseVersion({ RELEASE_VERSION: "a".repeat(40), VERCEL_GIT_COMMIT_SHA: "b" })).toBe("a".repeat(12));
    expect(releaseVersion({ VERCEL_GIT_COMMIT_SHA: "b" })).toBe("b");
    expect(releaseVersion({})).toBe("unknown");
  });
});
