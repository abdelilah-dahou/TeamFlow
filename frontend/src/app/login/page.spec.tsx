import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { invitationCode, invitationLink, offersPasswords, signUpOf, type SignUp } from "@/lib/registration";

const state = vi.hoisted(() => {
  // Read once, when the page is loaded.
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_test_invented";
  return { code: "", signUp: {} as object, passwords: true };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, loading: false, login: vi.fn() }) }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));
vi.mock("@/lib/registration", async (original) => ({
  ...(await original<typeof import("@/lib/registration")>()),
  useSignUp: () => state,
  usePasswordSignIn: () => state.passwords,
}));

import LoginPage from "./page";

const invitation = { email: "lina@example.test", workspace: "Shop", role: "member" };
const shown = (code: string, signUp: SignUp, passwords = true) => {
  Object.assign(state, { code, signUp, passwords });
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

describe("the login page where Clerk is the only way in", () => {
  const noPassword = (markup: string) => {
    expect(markup).not.toMatch(/<form|<input|password|with email/i);
    return markup;
  };

  it("leads to Clerk and nowhere else, whatever registration is", () => {
    for (const state of ["open", "closed"] as const) {
      expect(noPassword(shown("", { state }, false))).toContain('href="/sign-in"');
    }
  });

  it("sends an invited person to Clerk's sign-up, with the address to use", () => {
    const markup = noPassword(shown("abc", { state: "invited", code: "abc", invitation }, false));
    expect(markup).toContain("Join Shop");
    expect(markup).toContain("lina@example.test");
    expect(markup).toContain('href="/sign-up"');
  });

  it("explains a bad link, and offers Clerk only where anybody may register", () => {
    const problem = "This invitation link is not valid";
    expect(noPassword(shown("old", { state: "closed", problem }, false))).not.toContain("/sign-up");
    const open = noPassword(shown("old", { state: "open", problem }, false));
    expect(open).toContain(problem);
    expect(open).toContain('href="/sign-up"');
  });

  it("offers both where both are on", () => {
    const markup = shown("", { state: "open" });
    expect(markup).toContain('href="/sign-in"');
    expect(markup).toContain('type="password"');
  });

  it("believes the server; without an answer it offers passwords only when there is no Clerk", () => {
    expect(offersPasswords({ password_sign_in: false }, false)).toBe(false);
    expect(offersPasswords({ password_sign_in: true }, true)).toBe(true);
    expect(offersPasswords({}, true)).toBe(true);
    expect(offersPasswords(undefined, true)).toBe(false);
    expect(offersPasswords(undefined, false)).toBe(true);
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
