import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { invitationCode, invitationLink, signUpOf, type SignUp } from "@/lib/registration";

const state = vi.hoisted(() => ({ code: "", signUp: {} as object }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, loading: false, login: vi.fn() }) }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/lib/registration", async (original) => ({
  ...(await original<typeof import("@/lib/registration")>()),
  useSignUp: () => state,
}));

import LoginPage from "./page";

const invitation = { email: "lina@example.test", workspace: "Shop", role: "member" };
const shown = (code: string, signUp: SignUp) => {
  Object.assign(state, { code, signUp });
  return renderToStaticMarkup(createElement(LoginPage));
};

describe("the sign-up page", () => {
  beforeEach(() => vi.clearAllMocks());

  it("starts with signing in, whatever registration is", () => {
    for (const mode of ["open", "closed"] as const) {
      const markup = shown("", { state: mode });
      expect(markup).toContain("Sign in to workspace");
      expect(markup).not.toContain("invitation link");
    }
  });

  it("names the workspace and keeps the invited address", () => {
    const markup = shown("abc", { state: "invited", code: "abc", invitation });
    expect(markup).toContain("Join Shop");
    expect(markup).toMatch(/<input[^>]*type="email"[^>]*readOnly=""[^>]*value="lina@example.test"/);
    expect(markup).toContain("Create account");
    expect(markup).not.toContain("Company / organization");
  });

  it("explains in plain words how to get a link, without a form", () => {
    const markup = shown("old", { state: "closed", problem: "This invitation link is not valid" });
    expect(markup).toContain("This invitation link is not valid");
    expect(markup).toContain("You need an invitation link to make an account.");
    expect(markup).not.toContain("<form");
  });

  it("offers the usual form next to a bad link where anybody may register", () => {
    const markup = shown("old", { state: "open", problem: "This invitation link is not valid" });
    expect(markup).toContain("This invitation link is not valid");
    expect(markup).toContain("Company / organization");
  });
});

describe("invitation links", () => {
  it("keep the code behind the #, where no server sees it", () => {
    const link = new URL(invitationLink("https://web.example", "a-b_c"));
    expect(link.pathname + link.search).toBe("/login");
    expect(invitationCode(link.hash)).toBe("a-b_c");
    expect(invitationCode("")).toBe("");
    expect(invitationCode("#other=1")).toBe("");
  });

  it("decide what the page offers", () => {
    const refused = { error: new ApiError(403, { detail: "Not valid" }) };
    expect(signUpOf(undefined, "", { error: null })).toEqual({ state: "loading" });
    expect(signUpOf("open", "", { error: null })).toEqual({ state: "open", problem: undefined });
    expect(signUpOf("invited", "", { error: null })).toEqual({ state: "closed", problem: undefined });
    expect(signUpOf("open", "abc", { error: null })).toEqual({ state: "loading" });
    expect(signUpOf("invited", "abc", refused)).toEqual({ state: "closed", problem: "Not valid" });
    expect(signUpOf("invited", "abc", { data: invitation, error: null })).toEqual({ state: "invited", code: "abc", invitation });
  });
});
