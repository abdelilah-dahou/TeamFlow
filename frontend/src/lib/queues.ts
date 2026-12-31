import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ApiError,
  apiErrorDetail,
  getDeadLetterMessages,
  getQueueMetrics,
  purgeAllDeadLetters,
  replayAllDeadLetters,
  replayDeadLetterMessage,
  simulateTaskFailure,
} from "./api";
import type { DeadLetterMessage, DLQStatus } from "./types";

export type QueueFilter = "all" | Extract<DLQStatus, "pending" | "replayed" | "purged">;

/** The most failed tasks the server returns at once. */
export const DEAD_LETTER_LIMIT = 100;

const RUN_NAMES: Record<string, string> = {
  graph: "Agent swarm",
  chain: "Swarm chain",
  custom: "Custom agent",
  prompt: "Answer to a comment",
  release: "Release",
  "test-failure": "Test failure",
};

/** What a kind of run is called on this page. */
export function runName(kind: string): string {
  return RUN_NAMES[kind] ?? kind;
}

const QUEUES_KEY = ["queues"] as const;

/** The server answered that this account may not manage queues. */
export function isRefused(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403;
}

function retry(failures: number, err: Error): boolean {
  return failures < 1 && !(err instanceof ApiError && err.status < 500);
}

export function searchDeadLetters(messages: DeadLetterMessage[], search: string): DeadLetterMessage[] {
  const text = search.trim().toLowerCase();
  if (!text) return messages;
  return messages.filter((message) =>
    [message.task_name, runName(message.task_name), message.task_id, message.exception_class, message.exception_message].some((value) =>
      value?.toLowerCase().includes(text)
    )
  );
}

export function countOf(count: number): string {
  return `${count} failed ${count === 1 ? "task" : "tasks"}`;
}

/** What a "replay all" really did; some tasks can be refused while others go through. */
export function replayAllOutcome(result: { replayed_count: number; errors: string[] }) {
  const failed = result.errors.length;
  if (failed === 0) return { ok: true, message: `${countOf(result.replayed_count)} started again` };
  return {
    ok: false,
    message: `${countOf(result.replayed_count)} started again, ${failed} could not be replayed`,
    description: result.errors[0],
  };
}

export function useQueueMetrics() {
  return useQuery({ queryKey: [...QUEUES_KEY, "metrics"], queryFn: getQueueMetrics, retry });
}

export function useDeadLetters(filter: QueueFilter) {
  return useQuery({
    queryKey: [...QUEUES_KEY, "dead-letters", filter],
    queryFn: () => getDeadLetterMessages({ status: filter, limit: DEAD_LETTER_LIMIT }),
    retry,
  });
}

export function useQueueActions() {
  const queryClient = useQueryClient();
  // Also after a failure: someone else may have replayed or purged the task meanwhile.
  const refresh = () => queryClient.invalidateQueries({ queryKey: QUEUES_KEY });

  const replay = useMutation({
    mutationFn: replayDeadLetterMessage,
    onSuccess: () => toast.success("The run was started again"),
    onError: (err) => toast.error(apiErrorDetail(err, "The task could not be replayed.")),
    onSettled: refresh,
  });
  const replayAll = useMutation({
    mutationFn: replayAllDeadLetters,
    onSuccess: (result) => {
      const outcome = replayAllOutcome(result);
      const show = outcome.ok ? toast.success : toast.error;
      show(outcome.message, { description: outcome.description });
    },
    onError: (err) => toast.error(apiErrorDetail(err, "The failed tasks could not be replayed.")),
    onSettled: refresh,
  });
  const purgeAll = useMutation({
    mutationFn: purgeAllDeadLetters,
    onSuccess: (result) => toast.success(`${countOf(result.db_records_purged)} purged`),
    onError: (err) => toast.error(apiErrorDetail(err, "The failed tasks could not be purged.")),
    onSettled: refresh,
  });
  const simulate = useMutation({
    mutationFn: () => simulateTaskFailure("Test failure started from the queues page"),
    onSuccess: () => {
      toast.success("Test failure started", { description: "It appears here once it has failed." });
      window.setTimeout(refresh, 2500);
    },
    onError: (err) => toast.error(apiErrorDetail(err, "The test failure could not be started.")),
  });

  return { refresh, replay, replayAll, purgeAll, simulate };
}
