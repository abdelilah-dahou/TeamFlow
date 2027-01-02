import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runName } from "@/lib/queues";
import type { DeadLetterMessage } from "@/lib/types";
import { dayAndTime } from "@/lib/ui";
import { StatusBadge } from "./status-badge";

interface DeadLetterTableProps {
  messages: DeadLetterMessage[];
  replayingId: number | null;
  onOpen: (message: DeadLetterMessage) => void;
  onReplay: (id: number) => void;
}

const tries = (count: number): string => (count === 1 ? "tried again once" : `tried again ${count} times`);

/** The failed tasks as rows that fit a phone: what failed, why, and the button to run it again. */
export function DeadLetterTable({ messages, replayingId, onOpen, onReplay }: DeadLetterTableProps) {
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface">
      {messages.map((message) => (
        <li key={message.id} className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 py-4 sm:px-5">
          <div className="min-w-0 flex-1 basis-56">
            <button
              type="button"
              onClick={() => onOpen(message)}
              className="block max-w-full cursor-pointer truncate rounded-sm text-left text-sm font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
            >
              {runName(message.task_name)}
            </button>
            <p className="text-caption text-ink-muted">
              {dayAndTime(message.created_at)}
              {message.retry_count > 0 && `, ${tries(message.retry_count)}`}
            </p>
          </div>
          <div className="min-w-0 flex-[2] basis-72">
            <p className="truncate text-xs font-semibold text-ink">{message.exception_class}</p>
            <p className="line-clamp-2 break-words text-xs text-ink-muted">{message.exception_message}</p>
          </div>
          <div className="flex w-full items-center justify-between gap-4 sm:w-52">
            <StatusBadge status={message.status} />
            {message.status === "pending" && (
              <Button
                variant="secondary"
                size="sm"
                isLoading={replayingId === message.id}
                disabled={replayingId !== null}
                onClick={() => onReplay(message.id)}
                aria-label={`Replay ${runName(message.task_name)}`}
              >
                <RotateCcw className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                Replay
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
