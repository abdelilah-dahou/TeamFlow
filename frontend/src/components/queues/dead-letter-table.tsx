import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runName } from "@/lib/queues";
import type { DeadLetterMessage } from "@/lib/types";
import { StatusBadge } from "./status-badge";

interface DeadLetterTableProps {
  messages: DeadLetterMessage[];
  replayingId: number | null;
  onOpen: (message: DeadLetterMessage) => void;
  onReplay: (id: number) => void;
}

export function DeadLetterTable({ messages, replayingId, onOpen, onReplay }: DeadLetterTableProps) {
  return (
    <div className="relative overflow-x-auto rounded-control border border-line bg-surface">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-line bg-bg text-caption text-ink-muted">
            {["Status", "Task", "Error", "Retries", "Failed at"].map((label) => (
              <th key={label} scope="col" className="px-4 py-3">
                {label}
              </th>
            ))}
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {messages.map((message) => (
            <tr key={message.id} className="hover:bg-surface-raised">
              <td className="whitespace-nowrap px-4 py-3">
                <StatusBadge status={message.status} />
              </td>
              <td className="max-w-[220px] px-4 py-3">
                <button
                  type="button"
                  onClick={() => onOpen(message)}
                  className="block max-w-full cursor-pointer truncate rounded-sm font-bold text-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {runName(message.task_name)}
                </button>
                <span className="block truncate font-mono text-caption text-ink-muted">{message.task_id}</span>
              </td>
              <td className="max-w-xs px-4 py-3">
                <span className="block truncate font-semibold text-red-text">{message.exception_class}</span>
                <span className="block truncate text-caption text-ink-muted">{message.exception_message}</span>
              </td>
              <td className="px-4 py-3 font-mono text-ink">{message.retry_count}</td>
              <td className="whitespace-nowrap px-4 py-3 text-caption text-ink-muted">
                {new Date(message.created_at).toLocaleString()}
              </td>
              <td className="px-4 py-3 text-right">
                {message.status === "pending" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    isLoading={replayingId === message.id}
                    disabled={replayingId !== null}
                    onClick={() => onReplay(message.id)}
                    aria-label={`Replay ${runName(message.task_name)}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Replay
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
