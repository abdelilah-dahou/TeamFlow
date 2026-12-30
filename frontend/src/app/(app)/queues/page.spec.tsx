import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeadLetterInspector } from "@/components/queues/dead-letter-inspector";
import { PurgeDialog } from "@/components/queues/purge-dialog";
import { ApiError } from "@/lib/api";
import { isRefused, replayAllOutcome, searchDeadLetters } from "@/lib/queues";
import type { DeadLetterMessage, QueueMetrics } from "@/lib/types";

const state = vi.hoisted(() => ({ metrics: {} as object, list: {} as object }));
vi.mock("@/lib/queues", async (original) => ({
  ...(await original<typeof import("@/lib/queues")>()),
  useQueueMetrics: () => state.metrics,
  useDeadLetters: () => state.list,
}));

import QueuesPage from "./page";

const METRICS: QueueMetrics = {
  broker: { connected: true, broker_type: "Celery (redis)", message: "Broker answers" },
  queues: [{ name: "teamflow.tasks", messages: "N/A", consumers: 0, state: "unknown" }],
  dlq_summary: { total: 120, pending: 1, replayed: 100, purged: 19 },
  timestamp: "2026-12-30T18:00:00Z",
};
const FAILED: DeadLetterMessage = {
  id: 1,
  task_id: "uuid-1",
  task_name: "agents.run_graph",
  queue_name: "teamflow.tasks",
  routing_key: "tasks",
  exchange: "",
  payload: {},
  args: [7],
  kwargs: {},
  status: "pending",
  exception_class: "TimeoutError",
  exception_message: "Database timed out",
  traceback: "Traceback line",
  retry_count: 2,
  created_at: "2026-12-30T18:00:00Z",
  last_replayed_at: null,
};

const loaded = (data: unknown) => ({ data, error: null, isPending: false, isError: false, isFetching: false });
const failed = (status: number, message: string) => ({
  error: new ApiError(status, { message }),
  isPending: false,
  isError: true,
  isFetching: false,
});
const page = () =>
  renderToStaticMarkup(
    createElement(QueryClientProvider, { client: new QueryClient() }, createElement(QueuesPage))
  );
/** The opening tag of the button with this label. */
const button = (html: string, label: string) =>
  html.split("<button").find((part) => part.split("</button>")[0].endsWith(label)) ?? "";
const isDisabled = (tag: string) => tag.split(">")[0].includes('disabled=""');

describe("queues page", () => {
  beforeEach(() => {
    state.metrics = loaded(METRICS);
    state.list = loaded({ results: [FAILED], count: 120 });
  });

  it("shows what the server reports", () => {
    const html = page();
    for (const text of ["Celery (redis)", "Broker answers", "Depth not reported", "agents.run_graph", "TimeoutError"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("of 120");
    expect(isDisabled(button(html, "Replay all"))).toBe(false);
    expect(isDisabled(button(html, "Purge all"))).toBe(false);
  });

  it("says so when nothing failed, and offers nothing to replay or purge", () => {
    state.metrics = loaded({ ...METRICS, dlq_summary: { total: 0, pending: 0, replayed: 0, purged: 0 } });
    state.list = loaded({ results: [], count: 0 });
    const html = page();
    expect(html).toContain("No failed tasks");
    expect(isDisabled(button(html, "Replay all"))).toBe(true);
    expect(isDisabled(button(html, "Purge all"))).toBe(true);
  });

  it("shows only the refusal to someone the server refuses", () => {
    state.metrics = failed(403, "Forbidden");
    state.list = failed(403, "Forbidden");
    const html = page();
    expect(html).toContain("only TeamFlow platform administrators");
    expect(html).not.toContain("<button");
  });

  it("shows errors with a way to retry, never made-up data", () => {
    state.metrics = failed(503, "Agent engine is offline");
    state.list = failed(502, "Agent engine failed");
    const html = page();
    expect(html).toContain("Queue status is unavailable");
    expect(html).toContain("Agent engine is offline");
    expect(html).toContain("Failed tasks could not be loaded");
    expect(html.match(/Try again/g)).toHaveLength(2);
    expect(html).not.toContain("Connected");
    expect(html).not.toContain("teamflow.tasks");
  });

  it("shows a loading state before the first answer", () => {
    const loading = { error: null, isPending: true, isError: false, isFetching: true };
    state.metrics = loading;
    state.list = loading;
    const html = page();
    expect(html).toContain("Loading queue status");
    expect(html).toContain("Loading failed tasks");
  });
});

describe("queue dialogs and helpers", () => {
  it("offers replay only for a pending task", () => {
    const inspect = (status: DeadLetterMessage["status"]) =>
      renderToStaticMarkup(
        createElement(DeadLetterInspector, {
          message: { ...FAILED, status },
          replaying: false,
          onClose: () => {},
          onReplay: () => {},
        })
      );
    expect(inspect("pending")).toContain("Traceback line");
    expect(button(inspect("pending"), "Replay")).not.toBe("");
    expect(button(inspect("purged"), "Replay")).toBe("");
  });

  it("asks before purging and says how many", () => {
    const html = renderToStaticMarkup(
      createElement(PurgeDialog, { pending: 1, purging: false, onClose: () => {}, onConfirm: () => {} })
    );
    expect(html).toContain("Purge 1 failed task?");
    expect(html).toContain("cannot be undone");
  });

  it("does not call a partly failed replay a success", () => {
    expect(replayAllOutcome({ replayed_count: 2, errors: [] }).ok).toBe(true);
    const partly = replayAllOutcome({ replayed_count: 1, errors: ["ID 3: unregistered"] });
    expect(partly).toEqual({
      ok: false,
      message: "1 failed task sent back, 1 could not be replayed",
      description: "ID 3: unregistered",
    });
  });

  it("searches the task, its ID and its error", () => {
    expect(searchDeadLetters([FAILED], " DATABASE ")).toHaveLength(1);
    expect(searchDeadLetters([FAILED], "uuid-1")).toHaveLength(1);
    expect(searchDeadLetters([FAILED], "other")).toHaveLength(0);
  });

  it("treats only a 403 as a refusal", () => {
    expect(isRefused(new ApiError(403, null))).toBe(true);
    expect(isRefused(new ApiError(502, null))).toBe(false);
    expect(isRefused(null)).toBe(false);
  });
});
