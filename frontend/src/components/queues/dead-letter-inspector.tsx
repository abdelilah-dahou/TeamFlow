"use client";

import { useEffect } from "react";
import { Copy, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { DeadLetterMessage } from "@/lib/types";
import { StatusBadge } from "./status-badge";

const CODE =
  "mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-control border border-line bg-surface p-3 font-mono text-caption text-ink";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Traceback copied");
  } catch {
    toast.error("The traceback could not be copied.");
  }
}

interface InspectorProps {
  message: DeadLetterMessage;
  replaying: boolean;
  onClose: () => void;
  onReplay: (id: number) => void;
}

export function DeadLetterInspector({ message, replaying, onClose, onReplay }: InspectorProps) {
  const canReplay = message.status === "pending" && !replaying;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "r" || event.ctrlKey || event.metaKey || event.altKey || event.repeat || !canReplay) return;
      event.preventDefault();
      onReplay(message.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canReplay, message.id, onReplay]);

  const facts = [
    ["Task ID", message.task_id],
    ["Queue", message.queue_name],
    ["Exchange", message.exchange || "None"],
    ["Routing key", message.routing_key || "None"],
    ["Retries", String(message.retry_count)],
    ["Failed at", new Date(message.created_at).toLocaleString()],
    ["Last replayed", message.last_replayed_at ? new Date(message.last_replayed_at).toLocaleString() : "Never"],
  ];

  return (
    <Modal isOpen onClose={onClose} title="Failed task" description={message.task_name} maxWidth="3xl">
      <div className="space-y-4 text-xs">
        <div>
          <StatusBadge status={message.status} />
          <p className="mt-2 font-bold text-red-text">{message.exception_class}</p>
          <p className="mt-0.5 break-words text-ink-muted">{message.exception_message}</p>
        </div>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 border-b border-line pb-1.5">
              <dt className="shrink-0 text-ink-muted">{label}</dt>
              <dd className="break-all text-right font-mono text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <section>
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-ink">Traceback</h3>
            {message.traceback && (
              <Button variant="ghost" size="sm" onClick={() => void copy(message.traceback)}>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy
              </Button>
            )}
          </div>
          <pre className={CODE}>{message.traceback || "No traceback was recorded."}</pre>
        </section>
        <section>
          <h3 className="font-bold text-ink">Arguments and payload</h3>
          <pre className={CODE}>
            {JSON.stringify({ args: message.args, kwargs: message.kwargs, payload: message.payload }, null, 2)}
          </pre>
        </section>
        {message.status === "pending" && (
          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            <span className="text-caption text-ink-muted">
              Press <kbd className="rounded-sm bg-surface-raised px-1 py-0.5 font-mono">R</kbd> to replay
            </span>
            <Button size="sm" isLoading={replaying} onClick={() => onReplay(message.id)}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Replay
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
