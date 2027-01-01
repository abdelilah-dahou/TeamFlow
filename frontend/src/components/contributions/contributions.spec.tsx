import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentCard, AgentContributions, ContributionItem, ContributionsOverview } from "@/lib/contributions";
import type { User } from "@/lib/types";

const state = vi.hoisted(() => ({ role: "ceo", overview: {} as object, agent: {} as object }));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { role: state.role } as User }) }));
vi.mock("@/lib/queries", () => ({ useProjects: () => ({ data: [{ id: 7, name: "Shop" }] }) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ agentKey: "custom-a%20b" }) }));
vi.mock("@/lib/contributions", async (original) => ({
  ...(await original<typeof import("@/lib/contributions")>()),
  useContributionsOverview: () => state.overview,
  useAgentContributions: (key: string) => ({ ...state.agent, key }),
}));

import AgentsPage from "@/app/(app)/agents/page";
import AgentPage from "@/app/(app)/agents/[agentKey]/page";
import { ApiError } from "@/lib/api";
import { ContributionCalendar } from "./contribution-calendar";
import { ContributionFeed } from "./contribution-feed";

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const by_kind = { commit: 2, pull_request: 1, review: 0, comment: 0, ticket_completed: 1, deployment: 0 };
const range = { from: "2026-01-01", to: "2026-12-31", tz: "UTC" };
const days = [{ date: "2026-03-04", count: 4, level: 2 }];
const nora: AgentCard = {
  agent_key: "custom-nora", user_id: 9, name: "Nora", role: "member", title: "Writer", is_custom: true, is_active: false,
  total: 4, by_kind, active_days: 1, longest_streak: 1, current_streak: null, last_active_at: null, recent_days: [],
};
const overview: ContributionsOverview = { range, totals: { contributions: 4, active_agents: 1, by_kind }, days, agents: [nora] };
const item: ContributionItem = {
  id: 1, kind: "commit", title: "Add <b>totals</b>", url: "https://github.com/acme/shop/commit/1",
  occurred_at: "2026-03-04T10:00:00Z", project_id: 7, project_name: "Shop", task_id: 42,
};
const page: AgentContributions = { agent: nora, range, summary: nora, days, items: [item], next_cursor: null };

beforeEach(() => {
  Object.assign(state, { role: "ceo", overview: { data: overview }, agent: { data: { pages: [page] } } });
});

describe("the calendar", () => {
  const draw = (more: Partial<ComponentProps<typeof ContributionCalendar>> = {}) =>
    renderToStaticMarkup(createElement(ContributionCalendar, { label: "Work", ...range, days, onSelect: () => {}, ...more }));

  it("is a grid with every day of the year, its number in words, and one tab stop", () => {
    const markup = draw();
    expect(markup.match(/role="gridcell"/g)).toHaveLength(365);
    expect(markup.match(/role="row"/g)).toHaveLength(7);
    expect(markup).toContain('aria-label="4 contributions on Wednesday 4 March 2026"');
    expect(markup).toContain('aria-label="No contributions on Thursday 5 March 2026"');
    expect(markup.match(/tabindex="0"/gi)).toHaveLength(1);
  });

  it("stops the tab key at the chosen day, and says that it is chosen", () => {
    const markup = draw({ selected: "2026-03-04" });
    expect(markup).toMatch(/data-day="2026-03-04" tabindex="0"[^>]*aria-selected="true"/i);
    expect(markup.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(draw({ onSelect: undefined })).not.toContain("aria-selected");
  });

  it("marks the busy days by more than a colour", () => {
    expect(draw()).toContain("h-2/5 w-2/5");
    expect(text(draw({ days: [] }))).toContain("3–5");
  });
});

describe("the list", () => {
  it("links to the project and to GitHub, and shows titles as text", () => {
    const markup = renderToStaticMarkup(createElement(ContributionFeed, { items: [item] }));
    expect(markup).toContain('href="/projects/7"');
    expect(markup).toContain('href="https://github.com/acme/shop/commit/1"');
    expect(markup).toContain("&lt;b&gt;");
    expect(text(markup)).toContain("Ticket #42");
  });

  it("never links to an address that is not a web page", () => {
    const markup = renderToStaticMarkup(createElement(ContributionFeed, { items: [{ ...item, url: "javascript:alert(1)" }] }));
    expect(markup).not.toContain("javascript:");
  });
});

describe("the page of all agents", () => {
  const draw = () => renderToStaticMarkup(createElement(AgentsPage));

  it("shows figures and a card for each agent", () => {
    const markup = draw();
    expect(markup).toContain('href="/agents/custom-nora"');
    expect(text(markup)).toMatch(/Commits &amp; pull requests 3/);
    for (const words of ["Custom", "Turned off", "2 commits", "1 finished ticket"]) expect(text(markup)).toContain(words);
  });

  it("explains where work comes from when there is none", () => {
    state.overview = { data: { ...overview, totals: { ...overview.totals, contributions: 0 }, days: [] } };
    const markup = draw();
    expect(text(markup)).toContain("No contributions yet");
    expect(markup).toContain('href="/projects"');
    expect(markup).toContain('role="grid"');
  });

  it("waits, and says when the server does not answer", () => {
    state.overview = {};
    expect(draw()).toContain("Loading contributions");
    state.overview = { error: new Error("down") };
    expect(draw()).toContain('role="alert"');
  });
});

describe("the page of one agent", () => {
  const draw = () => renderToStaticMarkup(createElement(AgentPage));

  it("shows its figures, and no current streak for a year that is over", () => {
    const shown = text(draw());
    for (const words of ["Nora", "Writer", "Turned off", "Days with work", "This period is over", "Finished work"]) expect(shown).toContain(words);
  });

  it("lets only the owner and admins edit an agent of the workspace", () => {
    const canEdit = (role: string, agent = nora) => {
      state.role = role;
      state.agent = { data: { pages: [{ ...page, agent }] } };
      return text(draw()).includes("Edit agent");
    };
    expect([canEdit("ceo"), canEdit("admin"), canEdit("member"), canEdit("ceo", { ...nora, is_custom: false })]).toEqual([true, true, false, false]);
  });

  it("says so when there is no such agent", () => {
    state.agent = { error: new ApiError(404, { detail: "Agent not found." }) };
    expect(text(draw())).toContain("There is no such agent");
  });
});
