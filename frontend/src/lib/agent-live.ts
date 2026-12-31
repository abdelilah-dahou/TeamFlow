import { getAgentEvents, streamAgentEvents, type AgentEventQuery } from "./api";
import type { AgentEvent } from "./types";

/** Pause before opening the stream again after the server closed it during a run. */
const RECONNECT_MS = 1_000;
/** How often to ask again while nobody works, and the longest pause between failed tries. */
const QUIET_MS = 30_000;

interface FollowOptions {
  /** Continue after this event. Without it, the recorded events are fetched first. */
  after?: number;
  onHistory?: (events: AgentEvent[]) => void;
  onEvent: (event: AgentEvent) => void;
  /** The stream is open: the server answers. */
  onOpen?: () => void;
  /** No agent works in what is watched. */
  onIdle?: () => void;
  onError?: (error: unknown) => void;
}

export interface AgentFollower {
  /** A run was just started here: look now instead of at the next check. */
  wake: () => void;
  stop: () => void;
}

/**
 * Follows the agents at work. The stream is open only during a run; between runs it only checks now
 * and then. A stream that is cut opens again by itself, after the last event that arrived, and it
 * is closed while the browser tab is hidden.
 */
export function followAgentEvents(
  scope: Omit<AgentEventQuery, "after">,
  { after, onHistory, onEvent, onOpen, onIdle, onError }: FollowOptions
): AgentFollower {
  let last = after;
  let failures = 0;
  let stopped = false;
  let working = false;
  let woken = false;
  let connection = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const paused = () => stopped || document.hidden;

  function plan(delay: number) {
    clearTimeout(timer);
    if (!paused()) timer = setTimeout(() => void connect(), delay);
  }

  async function readHistory(): Promise<number> {
    try {
      const { events, last_event_id } = await getAgentEvents(scope);
      if (!stopped) onHistory?.(events ?? []);
      return last_event_id || events?.at(-1)?.id || 0;
    } catch {
      // The stream itself then starts at the first event.
      if (!stopped) onHistory?.([]);
      return 0;
    }
  }

  function receive(event: AgentEvent) {
    if (stopped) return;
    last = Math.max(last ?? 0, event.id);
    onEvent(event);
  }

  function opened() {
    failures = 0;
    if (!stopped) onOpen?.();
  }

  /** Reads one stream to its end and says how long to wait before the next. */
  async function listen(signal: AbortSignal): Promise<number> {
    try {
      last ??= await readHistory();
      const idle = await streamAgentEvents({ ...scope, after: last }, receive, signal, true, opened);
      // Started while this answer was ending: it may not have seen the new run.
      if (!idle || woken || signal.aborted) return RECONNECT_MS;
      onIdle?.();
      return QUIET_MS;
    } catch (error) {
      if (signal.aborted) return RECONNECT_MS;
      onError?.(error);
      return Math.min(QUIET_MS, RECONNECT_MS * 2 ** failures++);
    }
  }

  async function connect() {
    if (working || paused()) return;
    working = true;
    woken = false;
    connection = new AbortController();
    const delay = await listen(connection.signal);
    working = false;
    plan(delay);
  }

  function wake() {
    woken = true;
    if (!working) plan(0);
  }

  function onVisibility() {
    if (document.hidden) {
      clearTimeout(timer);
      connection.abort();
    } else wake();
  }

  document.addEventListener("visibilitychange", onVisibility);
  plan(0);

  return {
    wake,
    stop() {
      stopped = true;
      clearTimeout(timer);
      connection.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
