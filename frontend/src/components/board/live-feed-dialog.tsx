"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Radio, RefreshCw } from "lucide-react";
import { GenerativeMessageRenderer } from "@/components/generative";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { followAgentEvents } from "@/lib/agent-live";
import { apiErrorDetail, getAgentEvents } from "@/lib/api";
import { useAgentClusterStatus } from "@/lib/queries";
import type { AgentEvent, Role } from "@/lib/types";
import { Avatar, dayAndTime, roleLabel, StatusDot } from "@/lib/ui";
import { cn, valueLabel } from "@/lib/utils";

const DEFAULT_AGENTS = (["tech_lead", "backend", "frontend", "qa", "devops"] as Role[]).map((role) => ({ role, name: "" }));
const message = (error: unknown) => apiErrorDetail(error, error instanceof Error ? error.message : String(error));

/** What the agents of this project say and do, while they do it. */
export function LiveFeedDialog({ projectId, projectName, onClose }: { projectId: number; projectName: string; onClose: () => void }) {
  const { data: clusterStatus } = useAgentClusterStatus();
  const [feed, setFeed] = useState<AgentEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterAgent, setFilterAgent] = useState("all");
  const [liveStream, setLiveStream] = useState(true);
  const [streamError, setStreamError] = useState("");
  const lastEventId = useRef(0);

  const fetchFeed = useCallback(() => {
    getAgentEvents({ projectId })
      .then((res) => {
        setFeed(res.events || []);
        lastEventId.current = res.last_event_id || 0;
      })
      .catch((err) => setStreamError(message(err)))
      .finally(() => setLoading(false));
  }, [projectId]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  useEffect(() => {
    if (!liveStream || loading) return;
    const follower = followAgentEvents(
      { projectId },
      {
        after: lastEventId.current,
        onEvent: (event) => {
          lastEventId.current = Math.max(lastEventId.current, event.id);
          setFeed((current) => (current.some((item) => item.id === event.id) ? current : [...current, event].slice(-200)));
        },
        onOpen: () => setStreamError(""),
        onError: (error) => setStreamError(message(error)),
      }
    );
    return () => follower.stop();
  }, [liveStream, loading, projectId]);

  const agents = clusterStatus?.active_agents?.length ? clusterStatus.active_agents : DEFAULT_AGENTS;
  const shown = feed.filter(
    (item) =>
      filterAgent === "all" ||
      [item.sender_role, item.sender_key, item.sender_name].some((sender) => sender?.toLowerCase().includes(filterAgent.toLowerCase()))
  );

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="What the agents are doing"
      description={`In ${projectName}. New messages appear here by themselves.`}
      maxWidth="3xl"
      className="sm:h-[85vh]"
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface-overlay pb-3">
        <Select aria-label="Agent" boxClassName="w-auto flex-1 sm:w-60 sm:flex-none" value={filterAgent} onChange={(e) => setFilterAgent(e.target.value)}>
          <option value="all">All agents</option>
          {agents.map((agent) => (
            <option key={agent.role} value={agent.role === "tech_lead" ? "lead" : agent.role}>
              {agent.name || roleLabel(agent.role as Role, true)}
            </option>
          ))}
        </Select>
        <label className="flex cursor-pointer items-center gap-2 px-2 text-xs text-ink pointer-coarse:min-h-11">
          <input type="checkbox" checked={liveStream} onChange={(e) => setLiveStream(e.target.checked)} className="h-4 w-4 accent-red" />
          Follow live
        </label>
        <Button variant="ghost" size="sm" onClick={fetchFeed} className="sm:ml-auto">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>
      {streamError && (
        <p className="mt-3 text-xs text-warning-text" role="status">
          The live connection stopped and is being made again: {streamError}
        </p>
      )}
      <div role="log" aria-live="polite" aria-relevant="additions" aria-label="Live agent communication feed" className="divide-y divide-line">
        {shown.map((item) => (
          <FeedItem key={item.id} item={item} />
        ))}
      </div>
      {shown.length === 0 && !loading && (
        <EmptyState
          className="mt-4"
          icon={Radio}
          title="Nothing said yet"
          text="Open a ticket and run an agent on it, or name an agent in a comment. What it does then appears here."
        />
      )}
    </Modal>
  );
}

const DOTS: Partial<Record<AgentEvent["event_type"], string>> = {
  completed: "bg-success-text",
  failed: "bg-red",
  blocked: "bg-warning-text",
};

function FeedItem({ item }: { item: AgentEvent }) {
  const sender = item.sender_name || "TeamFlow";
  return (
    <article className="flex gap-3 py-4">
      <Avatar name={sender} size={28} isAi />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="font-semibold text-ink">{sender}</span>
          {item.recipient_key && (
            <span className="inline-flex items-center gap-1 text-ink-muted">
              <ArrowRight className="h-3.5 w-3.5" aria-label="to" />
              {item.recipient_key}
            </span>
          )}
          <StatusDot dot={cn("bg-line-strong", DOTS[item.event_type])}>{valueLabel(item.event_type)}</StatusDot>
          <time className="text-caption text-ink-muted">{dayAndTime(item.created_at)}</time>
        </div>
        <p className="text-caption text-ink-muted">
          Ticket {item.task}: {item.task_title}
        </p>
        <div className="mt-1.5">
          {/* Events can quote what a person wrote, such as a ticket's title. */}
          <GenerativeMessageRenderer content={item.message} writtenByAgent={false} metadata={item.metadata} />
        </div>
        {item.current_work && <p className="mt-1.5 text-caption text-ink-muted">Now: {item.current_work}</p>}
        {item.remaining_work.length > 0 && <p className="text-caption text-ink-muted">Still to do: {item.remaining_work.join(", ")}</p>}
      </div>
    </article>
  );
}
