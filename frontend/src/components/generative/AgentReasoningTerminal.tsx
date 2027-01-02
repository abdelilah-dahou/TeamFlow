"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Maximize2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import type { AgentEvent } from "@/lib/types";
import { StatusDot } from "@/lib/ui";
import { cn, valueLabel } from "@/lib/utils";

export interface AgentReasoningTerminalProps {
  events: AgentEvent[];
  isStreaming?: boolean;
  activeTokens?: string;
  activeAgent?: { name: string; role: string } | null;
  activeTool?: { name: string; args?: unknown; status: string } | null;
  onClear?: () => void;
  title?: string;
  maxHeight?: string;
  showIfEmpty?: boolean;
}

type Kind = "all" | "thought" | "tool_call" | "qa";

const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "thought", label: "Thoughts" },
  { value: "tool_call", label: "Tools" },
  { value: "qa", label: "QA" },
];

const DOTS: Partial<Record<AgentEvent["event_type"], string>> = {
  tool_call: "bg-info-text",
  completed: "bg-success-text",
  failed: "bg-red",
  blocked: "bg-warning-text",
};

const time = (value: string): string => new Date(value).toLocaleTimeString("en-GB");
const isQa = (e: AgentEvent): boolean =>
  e.sender_role === "qa" || Boolean(e.metadata && typeof e.metadata === "object" && "qa_gate" in e.metadata);

/** What agents think and do, line by line, while they do it. */
export function AgentReasoningTerminal(props: AgentReasoningTerminalProps) {
  const { events, isStreaming = false, activeTokens = "", activeAgent, onClear, title = "Live agent activity", maxHeight = "max-h-80", showIfEmpty = false } = props;
  const [kind, setKind] = useState<Kind>("all");
  const [isLarge, setIsLarge] = useState(false);

  const shown = useMemo(() => {
    if (kind === "all") return events;
    return events.filter((e) => (kind === "qa" ? isQa(e) : e.event_type === kind));
  }, [events, kind]);

  if (events.length === 0 && !isStreaming && !showIfEmpty) return null;

  const copyLog = () => {
    const text = events.map((e) => `[${time(e.created_at)}] ${e.sender_name || "Agent"} (${e.event_type}): ${e.message}`).join("\n");
    void navigator.clipboard.writeText(text);
    toast.success("Copied");
  };
  const list = (height: string) => <EventList events={shown} writing={isStreaming ? activeTokens : ""} isStreaming={isStreaming} className={height} />;

  return (
    <section aria-label={title} className="rounded-card border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 pl-4 pr-2">
        <div className="min-w-0 flex-1 basis-44">
          <h3 className="text-base font-bold text-ink">{title}</h3>
          <StatusDot dot={isStreaming ? "bg-success-text animate-pulse motion-reduce:animate-none" : "bg-line-strong"} className="text-ink-muted">
            {isStreaming ? `${activeAgent?.name ?? "An agent"} is working` : `${events.length} messages, nobody at work now`}
          </StatusDot>
        </div>
        <Select
          aria-label="Show"
          boxClassName="w-32"
          className="h-8 text-xs"
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
        >
          {KINDS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <div className="flex">
          <ToolButton label="Copy the messages" icon={Copy} onClick={copyLog} />
          {onClear && <ToolButton label="Clear the list" icon={Trash2} onClick={onClear} />}
          <ToolButton label="Show larger" icon={Maximize2} onClick={() => setIsLarge(true)} />
        </div>
      </header>
      {list(maxHeight)}
      <Modal isOpen={isLarge} onClose={() => setIsLarge(false)} title={title} maxWidth="4xl" className="sm:h-[85vh]">
        {list("")}
      </Modal>
    </section>
  );
}

function ToolButton({ label, icon: Icon, onClick }: { label: string; icon: typeof Copy; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" className="text-ink-muted" aria-label={label} title={label} onClick={onClick}>
      <Icon className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}

function EventList({ events, writing, isStreaming, className }: { events: AgentEvent[]; writing: string; isStreaming: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null);
  // The newest message stays in sight, without moving the page around the list.
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [events, writing]);

  return (
    <div ref={box} className={cn("divide-y divide-line overflow-y-auto px-4 text-xs", className)}>
      {events.length === 0 && !isStreaming && <p className="py-4 text-ink-muted">Nothing to show. Messages appear here while an agent works.</p>}
      {events.map((event) => (
        <EventLine key={event.id} event={event} />
      ))}
      {writing && (
        <p className="whitespace-pre-wrap py-3 text-ink">
          {writing}
          <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-ink align-middle motion-reduce:animate-none" aria-hidden="true" />
        </p>
      )}
    </div>
  );
}

function EventLine({ event }: { event: AgentEvent }) {
  const details = event.event_type === "tool_call" && event.metadata;
  const tool = event.metadata && typeof event.metadata === "object" && "tool_name" in event.metadata ? String(event.metadata.tool_name) : "";
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center gap-x-2 text-caption text-ink-muted">
        <span className="font-semibold text-ink">{event.sender_name || "Agent"}</span>
        <StatusDot dot={DOTS[event.event_type] ?? "bg-line-strong"}>{valueLabel(event.event_type)}</StatusDot>
        {tool && <span className="font-mono">{tool}</span>}
        <time className="ml-auto tabular-nums">{time(event.created_at)}</time>
      </div>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-ink">{event.message}</p>
      {details && (
        <details className="mt-1 text-caption text-ink-muted">
          <summary className="flex cursor-pointer items-center pointer-coarse:min-h-11">What it was given and what came back</summary>
          <pre className="mt-1 overflow-x-auto rounded-control bg-surface-sunken p-3 font-mono">{JSON.stringify(event.metadata, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
