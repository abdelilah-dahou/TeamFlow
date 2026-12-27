"use client";

import React, { useEffect, useRef, useState, useMemo } from "react";
import {
  Terminal,
  Loader2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Layers,
  CheckCircle2,
  XCircle,
  Bot,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Trash2,
} from "lucide-react";
import type { AgentEvent } from "@/lib/types";
import { toast } from "sonner";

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

export function AgentReasoningTerminal({
  events,
  isStreaming = false,
  activeTokens = "",
  activeAgent,
  onClear,
  title = "Live agent activity",
  maxHeight = "max-h-80",
  showIfEmpty = false,
}: AgentReasoningTerminalProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [filterType, setFilterType] = useState<"all" | "thought" | "tool_call" | "qa">("all");
  const [expandedTools, setExpandedTools] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (isExpanded) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [events, activeTokens, isExpanded]);

  const toggleTool = (id: number) => {
    setExpandedTools((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyLog = () => {
    const text = events
      .map(
        (e) =>
          `[${new Date(e.created_at).toLocaleTimeString()}] ${e.sender_name || "Agent"} (${e.event_type}): ${
            e.message
          }`
      )
      .join("\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Execution logs copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredEvents = useMemo(() => {
    if (filterType === "all") return events;
    if (filterType === "thought") return events.filter((e) => e.event_type === "thought");
    if (filterType === "tool_call") return events.filter((e) => e.event_type === "tool_call");
    if (filterType === "qa")
      return events.filter(
        (e) =>
          e.sender_role === "qa" ||
          (e.metadata && typeof e.metadata === "object" && "qa_gate" in e.metadata)
      );
    return events;
  }, [events, filterType]);

  if (events.length === 0 && !isStreaming && !showIfEmpty) {
    return null;
  }

  const containerClasses = isFullscreen
    ? "fixed inset-4 z-80 flex flex-col bg-bg border border-red-line rounded-modal shadow-modal overflow-hidden"
    : "rounded-card border border-line bg-bg shadow-float overflow-hidden text-xs";

  return (
    <div className={containerClasses}>
      {/* Terminal Bar */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-surface border-b border-line">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex h-2.5 w-2.5 items-center justify-center">
            {isStreaming ? (
              <>
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success-text opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-success-text" />
              </>
            ) : (
              <span className="inline-flex rounded-full h-2 w-2 bg-red" />
            )}
          </div>
          <Terminal className="h-3.5 w-3.5 text-ink-muted" />
          <span className="type-overline text-ink">
            {title}
          </span>

          {isStreaming ? (
            <span className="text-caption font-mono px-2 py-0.5 rounded-sm bg-success-soft border border-success-text/35 text-success-text font-semibold flex items-center gap-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-success-text" />
              <span>Streaming live (SSE)</span>
            </span>
          ) : (
            <span className="text-caption font-mono px-2 py-0.5 rounded-sm bg-surface-raised text-ink-muted font-medium">
              {events.length} events logged
            </span>
          )}

          {activeAgent && (
            <span className="text-caption font-mono text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm flex items-center gap-1">
              <Bot className="h-3.5 w-3.5 text-ink-muted" />
              <span>{activeAgent.name}</span>
            </span>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5">
          {/* Filter Pills */}
          <div className="hidden sm:flex items-center gap-1 mr-2 bg-surface p-0.5 rounded-control border border-line">
            {(["all", "thought", "tool_call", "qa"] as const).map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() => setFilterType(ft)}
                className={`px-2 py-0.5 text-caption font-mono rounded-sm capitalize transition cursor-pointer ${
                  filterType === ft
                    ? "bg-red text-on-red font-bold"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {ft === "all" ? "All" : ft === "thought" ? "Thoughts" : ft === "tool_call" ? "Tools" : "QA"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={copyLog}
            className="p-1 rounded-sm text-ink-muted hover:text-ink hover:bg-surface-raised transition cursor-pointer"
            title="Copy execution logs"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-success-text" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          {onClear && (
            <button
              type="button"
              onClick={onClear}
              className="p-1 rounded-sm text-ink-muted hover:text-ink hover:bg-surface-raised transition cursor-pointer"
              title="Clear logs"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1 rounded-sm text-ink-muted hover:text-ink hover:bg-surface-raised transition cursor-pointer"
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 rounded-sm text-ink-muted hover:text-ink hover:bg-surface-raised transition cursor-pointer"
            title={isExpanded ? "Collapse" : "Expand"}
          >
            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Terminal Content Area */}
      {isExpanded && (
        <div
          className={`p-3 overflow-y-auto space-y-2 font-mono text-caption bg-bg ${
            isFullscreen ? "flex-1" : maxHeight
          }`}
        >
          {filteredEvents.length === 0 && !isStreaming && (
            <div className="text-center py-6 text-ink-muted font-mono text-xs">
              No live reasoning events yet. Dispatch a task or swarm to stream agent steps.
            </div>
          )}

          {filteredEvents.map((e) => {
            const isThought = e.event_type === "thought";
            const isTool = e.event_type === "tool_call";
            const isCompleted = e.event_type === "completed";
            const isFailed = e.event_type === "failed";
            const isToolExpanded = expandedTools[e.id];

            return (
              <div
                key={e.id}
                className={`p-2.5 rounded-control border transition-all duration-150 ${
                  isThought
                    ? "bg-red-soft border-red-line text-red-text"
                    : isTool
                    ? "bg-warning-soft border-warning-text/35 text-warning-text"
                    : isCompleted
                    ? "bg-success-soft border-success-text/35 text-success-text"
                    : isFailed
                    ? "bg-red-soft border-red-line text-red-text"
                    : "bg-surface border-line text-ink"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isThought ? (
                      <Sparkles className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                    ) : isTool ? (
                      <Layers className="h-3.5 w-3.5 text-warning-text shrink-0" />
                    ) : isCompleted ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                    ) : isFailed ? (
                      <XCircle className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                    ) : (
                      <Bot className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                    )}
                    <span className="type-overline text-ink">
                      {e.sender_name || "Agent"} · {e.event_type}
                    </span>
                    {e.metadata && typeof e.metadata === "object" && "tool_name" in e.metadata && (
                      <span className="bg-warning-soft border border-warning-text/35 text-warning-text px-1.5 py-0.5 rounded-sm text-caption font-bold font-mono">
                        {String(e.metadata.tool_name)}
                      </span>
                    )}
                  </div>
                  <span className="text-caption text-ink-muted font-mono">
                    {new Date(e.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                </div>

                <div className="text-xs text-ink whitespace-pre-wrap leading-relaxed">
                  {e.message}
                </div>

                {/* Tool parameters & output disclosure */}
                {isTool && e.metadata && (
                  <div className="mt-2 pt-1.5 border-t border-warning-text/35">
                    <button
                      type="button"
                      onClick={() => toggleTool(e.id)}
                      className="text-caption font-mono text-warning-text hover:text-warning-text flex items-center gap-1 cursor-pointer"
                    >
                      {isToolExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      <span>{isToolExpanded ? "Hide tool details" : "View tool arguments & result"}</span>
                    </button>
                    {isToolExpanded && (
                      <pre className="mt-1.5 p-2 rounded-control bg-bg text-caption text-warning-text font-mono overflow-x-auto">
                        {JSON.stringify(e.metadata, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Active Streaming Token Delta with Pulse Cursor */}
          {isStreaming && activeTokens && (
            <div className="p-2.5 rounded-control border border-success-text/35 bg-success-soft text-success-text">
              <div className="type-overline flex items-center gap-1.5 mb-1 text-success-text">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Streaming partial tokens…</span>
              </div>
              <div className="text-xs font-mono text-success-text whitespace-pre-wrap leading-relaxed">
                {activeTokens}
                <span className="inline-block w-1.5 h-3.5 bg-success-text ml-1 animate-pulse align-middle" />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}
