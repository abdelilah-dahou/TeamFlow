import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  data: undefined as object | undefined,
  user: null as object | null,
  send: undefined as ((confirmed: object) => unknown) | undefined,
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({ ...(await original<object>()), apiFetch }));
vi.mock("@tanstack/react-query", () => ({
  keepPreviousData: undefined,
  useQueryClient: () => ({}),
  useMutation: ({ mutationFn }: { mutationFn: typeof state.send }) => {
    state.send = mutationFn;
    return { isPending: false, mutate: vi.fn() };
  },
  useQuery: () => ({ data: state.data, isPlaceholderData: false }),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@/components/ThemeToggle", () => ({ ThemeToggle: () => null }));

import { AiAccessNotice } from "./AiAccessNotice";
import { BotHandoffPanel } from "./BotHandoffPanel";
import { CustomAgentForm } from "./CustomAgentModal";
import { NoContributions } from "./contributions/notices";
import { PlainLanding } from "./landing/PlainLanding";
import { agentRunsAreOn, peoplePage } from "@/lib/agent-runs";

afterEach(() => vi.unstubAllEnvs());
const switchedOff = () => vi.stubEnv("NEXT_PUBLIC_AGENT_RUNS_ENABLED", "false");

const answer = {
  can_send: false,
  bot: null as string | null,
  bots: [] as object[],
  content_hash: "hash",
  ticket: { title: "A ticket", description: "" },
  handoff: null as object | null,
};
const ASTA = { id: 7, name: "Asta" };
function panel(data: Partial<typeof answer> | undefined, props: Partial<ComponentProps<typeof BotHandoffPanel>> = {}) {
  state.data = data && { ...answer, ...data };
  return renderToStaticMarkup(createElement(BotHandoffPanel, { taskId: 1, assignee: null, commentCount: 0, onAssign: () => {}, ...props }));
}

describe("the bots on a ticket", () => {
  it("shows nothing while loading, where the relay is off and to who may not send", () => {
    expect(panel(undefined)).toBe("");
    expect(panel({})).toBe("");
  });

  it("offers the bots when nobody or somebody else has the ticket", () => {
    const markup = panel({ bots: [ASTA, { id: 8, name: "audit" }] });
    expect(markup).toContain('aria-label="Assign to Asta"');
    expect(markup).toContain('aria-label="Assign to audit"');
    expect(markup).not.toContain("Send to the bot");
  });

  it("offers to send a ticket that a bot has, and nothing more while the bot works", () => {
    const ready = panel({ can_send: true, bots: [ASTA] }, { assignee: 7, agentName: "Asta" });
    expect(ready).toContain("Send to the bot");
    expect(ready).not.toContain("Assign to");
    const working = panel({ can_send: true, bots: [ASTA], handoff: { agent_name: "Asta", status: "waiting", error: "" } });
    expect(working).toContain("Its answer will appear in the comments");
    expect(working).not.toMatch(/Send|Assign to/);
  });

  it("sends the text and the bot that were on the screen", () => {
    panel({ can_send: true, bot: "asta" });
    state.send!({ contentHash: "hash", title: "A ticket", description: "", bot: "asta" });
    expect(apiFetch).toHaveBeenCalledWith("/agents/bots/1/", { method: "POST", body: { content_hash: "hash", bot: "asta" } });
  });

  it("lets another bot take a ticket after one has answered", () => {
    const markup = panel({ bots: [ASTA], handoff: { agent_name: "audit", status: "answered", error: "" } });
    expect(markup).toContain("The answer is in the comments");
    expect(markup).toContain('aria-label="Assign to Asta"');
  });
});

describe("where the built-in agents are switched off", () => {
  it("only the word false switches them off", () => {
    expect([agentRunsAreOn(), peoplePage()]).toEqual([true, "People & AI agents"]);
    vi.stubEnv("NEXT_PUBLIC_AGENT_RUNS_ENABLED", "");
    expect(agentRunsAreOn()).toBe(true);
    switchedOff();
    expect([agentRunsAreOn(), peoplePage()]).toEqual([false, "People & bots"]);
  });

  it("does not say that an operator could allow them", () => {
    state.user = { organization_ai_allowed: false };
    expect(renderToStaticMarkup(createElement(AiAccessNotice))).toContain("has to allow");
    switchedOff();
    expect(renderToStaticMarkup(createElement(AiAccessNotice))).toBe("");
  });

  it("says what a bot follows, and where its answers are", () => {
    switchedOff();
    const form = renderToStaticMarkup(createElement(CustomAgentForm, { onClose: () => {} }));
    expect(form).toContain("A bot follows the instructions it has in Orca");
    expect(form).not.toMatch(/language model|Can write code/);
    expect(renderToStaticMarkup(createElement(NoContributions))).toContain("in the comments of its ticket");
  });

  it("has a first page that promises no agents", () => {
    state.user = null;
    const markup = renderToStaticMarkup(createElement(PlainLanding));
    expect(markup).toContain('href="/login"');
    expect(markup).not.toMatch(/agent|swarm|autonom|\bAI\b|gemini/i);
    state.user = { id: 1 };
    expect(renderToStaticMarkup(createElement(PlainLanding))).toContain('href="/dashboard"');
  });
});
