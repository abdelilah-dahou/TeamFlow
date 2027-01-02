/**
 * Whether the built-in AI agents can work here. An operator without a model key switches them off with
 * AGENT_RUNS_ENABLED=false on the API, and NEXT_PUBLIC_AGENT_RUNS_ENABLED=false when the web app is built.
 * Then no page offers them. The operator's own bots do not need them: see components/BotHandoffPanel.
 */
export const agentRunsAreOn = (): boolean => process.env.NEXT_PUBLIC_AGENT_RUNS_ENABLED !== "false";

/** What the page with the members is called: without built-in agents, the only ones there are bots. */
export const peoplePage = (): string => (agentRunsAreOn() ? "People & AI agents" : "People & bots");
