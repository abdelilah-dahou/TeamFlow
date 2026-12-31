import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentEvent } from "./types";

const api = vi.hoisted(() => ({ getAgentEvents: vi.fn(), streamAgentEvents: vi.fn() }));
vi.mock("./api", () => api);

import { followAgentEvents, type AgentFollower } from "./agent-live";

const page = Object.assign(new EventTarget(), { hidden: false });
const event = (id: number) => ({ id }) as AgentEvent;
const after = () => api.streamAgentEvents.mock.calls.map(([query]) => query.after);

/** One answer of the server: it sends these events and then ends, or breaks. */
function answers(...list: { events?: number[]; idle?: boolean; cut?: boolean }[]) {
  for (const { events = [], idle = false, cut } of list) {
    api.streamAgentEvents.mockImplementationOnce(async (_query, onEvent, _signal, _retry, onOpen) => {
      if (cut) throw new Error("cut");
      onOpen();
      events.forEach((id) => onEvent(event(id)));
      return idle;
    });
  }
}
/** An answer that stays open until the page closes it. */
function staysOpen() {
  api.streamAgentEvents.mockImplementationOnce(
    (_query, _onEvent, signal: AbortSignal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))))
  );
}

describe("following the agents", () => {
  let follower: AgentFollower;
  const seen = { onEvent: vi.fn(), onIdle: vi.fn(), onError: vi.fn(), onHistory: vi.fn() };
  const follow = (from?: number) => (follower = followAgentEvents({ taskId: 7 }, { after: from, ...seen }));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    vi.stubGlobal("document", page);
    page.hidden = false;
    api.getAgentEvents.mockResolvedValue({ events: [event(3)], last_event_id: 3 });
    api.streamAgentEvents.mockResolvedValue(true);
  });
  afterEach(() => {
    follower.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts after the recorded events", async () => {
    follow();
    await vi.advanceTimersByTimeAsync(0);
    expect(seen.onHistory).toHaveBeenCalledWith([event(3)]);
    expect(after()).toEqual([3]);
  });

  it("opens again after the last event when the server ends the answer during a run", async () => {
    answers({ events: [4, 5] }, { events: [6], idle: true });
    follow(3);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(after()).toEqual([3, 5]);
    expect(seen.onIdle).toHaveBeenCalledTimes(1);
  });

  it("only looks now and then while nobody works, and at once after a run is started", async () => {
    follow(0);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(after()).toHaveLength(1);
    follower.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(after()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(after()).toHaveLength(3);
  });

  it("recovers from a cut, waiting longer after each failure", async () => {
    answers({ events: [9], cut: true }, { cut: true }, { cut: true }, { events: [1], idle: true });
    follow(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(after()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(after()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(after()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(4_001);
    expect(after()).toHaveLength(4);
    expect(seen.onError).toHaveBeenCalledTimes(3);
    expect(seen.onEvent).toHaveBeenCalledWith(event(1));
  });

  it("closes while the tab is hidden and opens when it is shown again", async () => {
    staysOpen();
    follow(2);
    await vi.advanceTimersByTimeAsync(0);
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(after()).toHaveLength(1);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(after()).toEqual([2, 2]);
    expect(seen.onError).not.toHaveBeenCalled();
  });

  it("does nothing more once stopped", async () => {
    staysOpen();
    follow(0);
    await vi.advanceTimersByTimeAsync(0);
    follower.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(after()).toHaveLength(1);
    expect(seen.onError).not.toHaveBeenCalled();
  });
});
