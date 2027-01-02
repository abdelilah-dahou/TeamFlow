import { describe, expect, it } from "vitest";
import { clerkStep, leadsIn } from "./clerk-step";

const signedIn = {
  clerkLoaded: true,
  clerkSignedIn: true,
  leaving: false,
  teamflowLoading: false,
  hasTeamflowUser: false,
  otherPerson: false,
  failedHere: false,
};

describe("what happens with a Clerk session", () => {
  it("becomes a TeamFlow session once, and only when both sides are known", () => {
    expect(clerkStep(signedIn)).toBe("exchange");
    expect(clerkStep({ ...signedIn, hasTeamflowUser: true })).toBe("nothing");
    expect(clerkStep({ ...signedIn, clerkLoaded: false })).toBe("wait");
    expect(clerkStep({ ...signedIn, teamflowLoading: true })).toBe("wait");
    expect(clerkStep({ ...signedIn, clerkSignedIn: false })).toBe("nothing");
  });

  it("ends after signing out of TeamFlow, and never signs the person in again", () => {
    for (const hasTeamflowUser of [true, false]) {
      for (const teamflowLoading of [true, false]) {
        expect(clerkStep({ ...signedIn, leaving: true, hasTeamflowUser, teamflowLoading })).toBe("sign-out");
      }
    }
    expect(clerkStep({ ...signedIn, leaving: true, failedHere: true })).toBe("nothing");
    expect(clerkStep({ ...signedIn, leaving: true, clerkSignedIn: false })).toBe("nothing");
  });

  it("replaces the TeamFlow session of somebody else", () => {
    const other = { ...signedIn, hasTeamflowUser: true, otherPerson: true };
    expect(clerkStep(other)).toBe("exchange");
    expect(clerkStep({ ...other, leaving: true })).toBe("sign-out");
    expect(clerkStep({ ...other, clerkSignedIn: false })).toBe("nothing");
    expect(clerkStep({ ...other, failedHere: true })).toBe("nothing");
  });

  it("does not try again and again on the same page after a failure", () => {
    expect(clerkStep({ ...signedIn, failedHere: true })).toBe("nothing");
  });
});

describe("pages that lead in", () => {
  it("are the landing, login, sign-in and sign-up pages", () => {
    for (const path of ["/", "/login", "/sign-in", "/sign-in/factor-one", "/sign-up", "/sign-up/verify"]) expect(leadsIn(path)).toBe(true);
    for (const path of ["/dashboard", "/sign-internal", "/team"]) expect(leadsIn(path)).toBe(false);
  });
});
