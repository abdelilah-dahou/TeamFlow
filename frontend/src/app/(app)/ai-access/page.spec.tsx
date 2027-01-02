import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AiAccessNotice } from "@/components/AiAccessNotice";
import type { PlatformWorkspace, PlatformWorkspaces } from "@/lib/ai-access";
import { ApiError } from "@/lib/api";

const state = vi.hoisted(() => ({ list: {} as object, user: {} as object }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@/lib/ai-access", () => ({
  usePlatformWorkspaces: () => state.list,
  useAiAccessMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));

import AiAccessPage from "./page";

const row = (id: number, ai_allowed: boolean): PlatformWorkspace => ({
  id, name: `Shop ${id}`, founder: "nora@example.test", members: 1, created_at: "2026-12-30T18:00:00Z", ai_allowed,
});
const shown = (data: PlatformWorkspaces | undefined, error: Error | null = null) => {
  state.list = { data, error, isError: Boolean(error) };
  return renderToStaticMarkup(createElement(AiAccessPage));
};

describe("AI access, for platform staff", () => {
  it("offers to allow or stop each workspace", () => {
    const markup = shown({ ai_access: "approved", total: 300, workspaces: [row(1, false), row(2, true)] });
    expect(markup).toContain('aria-label="Allow AI agents for Shop 1"');
    expect(markup).toContain('aria-label="Stop AI agents for Shop 2"');
    expect(markup).toContain("The newest 2 of 300");
    expect(markup).not.toContain("AI_ACCESS_MODE");
  });

  it("says when the setting lets every workspace in", () => {
    expect(shown({ ai_access: "all", total: 0, workspaces: [] })).toContain("AI_ACCESS_MODE");
  });

  it("is closed to everybody else", () => {
    const markup = shown(undefined, new ApiError(403, {}));
    expect(markup).toContain("have access to this page");
    expect(markup).not.toContain("Search workspaces");
  });
});

describe("the notice where agents are started", () => {
  const notice = (user: object) => {
    state.user = user;
    return renderToStaticMarkup(createElement(AiAccessNotice));
  };

  it("shows only in a workspace that is not allowed", () => {
    expect(notice({ organization_ai_allowed: false })).toContain("The operator of this TeamFlow has to allow them first");
    expect(notice({ organization_ai_allowed: true })).toBe("");
    expect(notice({})).toBe("");
  });
});
