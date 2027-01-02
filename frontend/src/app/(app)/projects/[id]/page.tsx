"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { BookOpen, Ellipsis, FolderGit2, FolderX, Plus, Radio, Sparkles, Timer, X } from "lucide-react";
import { toast } from "sonner";
import { BotHandoffPanel } from "@/components/BotHandoffPanel";
import { CONNECT_GITHUB_HREF } from "@/components/RepositoryNotice";
import { Board } from "@/components/board/board";
import { BoardFilters, NO_FILTER, type BoardFilter } from "@/components/board/board-filters";
import { LiveFeedDialog } from "@/components/board/live-feed-dialog";
import { NewTicketDialog } from "@/components/board/new-ticket-dialog";
import { PlanDialog } from "@/components/board/plan-dialog";
import { RepositoryDialog } from "@/components/board/repository-dialog";
import { AgentReasoningTerminal, AgentToolConfirmationModal } from "@/components/generative";
import { ProjectStatusDot, RepositoryLink } from "@/components/projects/project-parts";
import { KanbanSkeleton } from "@/components/skeletons/KanbanSkeleton";
import { AgentWork } from "@/components/ticket/agent-work";
import { AgentsBox } from "@/components/ticket/agents-box";
import { CommentList, PromptBox } from "@/components/ticket/comments";
import { TicketCriteria } from "@/components/ticket/criteria";
import { TicketHistory } from "@/components/ticket/history";
import { PulsePlan } from "@/components/ticket/pulse-plan";
import { QaDecision, QaNote } from "@/components/ticket/qa-decision";
import { ReleaseNotice } from "@/components/ticket/release-notice";
import { TicketFacts } from "@/components/ticket/ticket-facts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState, LoadError } from "@/components/ui/empty-state";
import { Menu } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { TabBar } from "@/components/ui/tab-bar";
import { StageTrack } from "@/components/ui/track";
import {
  ApiError,
  apiErrorDetail,
  apiFetch,
  approveRelease,
  createPulsePlanItem,
  dispatchAgentSwarm,
  executeSwarmChain,
  getAgentTraces,
  getPulseDashboard,
  ingestRAGKnowledge,
  isTooMany,
  listApprovals,
  normalizeList,
  rejectRelease,
  startPulseFocus,
  updatePulseFocus,
} from "@/lib/api";
import { followAgentEvents, type AgentFollower } from "@/lib/agent-live";
import { useAuth } from "@/lib/auth";
import { assignedCustomAgent } from "@/lib/custom-agents";
import { isRefused } from "@/lib/queues";
import type {
  AgentEvent,
  AgentExecutionTrace,
  Project,
  PulseFocusSession,
  PulsePlanItem,
  PulseTimeBlock,
  Task,
  TaskStatus,
  User,
} from "@/lib/types";
import { PriorityMark, STAGES, TASK_STATUS_LABELS, TaskTypeMark } from "@/lib/ui";
import { type ToolConfirmationRequest } from "@/lib/useAgentStream";

interface TaskCommentResponse {
  agent_replies?: Array<{ agent_name?: string }>;
  agent_run?: AgentExecutionTrace;
}

function getErrorMessage(error: unknown): string {
  return apiErrorDetail(error, error instanceof Error ? error.message : String(error));
}

/** One shape for a release approval, whether it arrived by stream or by fetch. */
function approvalToConfirmation(approval: {
  id: number;
  title: string;
  description: string;
  danger_level: string;
  tool_args: Record<string, unknown>;
}): ToolConfirmationRequest {
  return {
    id: `approval-${approval.id}`,
    approvalId: approval.id,
    toolName: "release",
    title: approval.title,
    description: approval.description,
    arguments: approval.tool_args,
    dangerLevel: (approval.danger_level as "low" | "medium" | "high") || "high",
  };
}

export default function ProjectBoardPage() {
  const params = useParams<{ id: string }>();
  const projectId = Number(params.id);
  const { user } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [teamMembers, setTeamMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [selected, setSelected] = useState<Task | null>(null);
  const [filter, setFilter] = useState<BoardFilter>(NO_FILTER);
  const [newTicketIn, setNewTicketIn] = useState<TaskStatus | null>(null);
  const [openDialog, setOpenDialog] = useState<"plan" | "repository" | "feed" | null>(null);
  const [ingestingRag, setIngestingRag] = useState(false);

  async function handleIngestRag() {
    setIngestingRag(true);
    try {
      const res = await ingestRAGKnowledge(projectId);
      toast.success(res.message || "Agents can now look things up in this project");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setIngestingRag(false);
    }
  }

  const deepLinkHandledRef = useRef(false);

  const load = useCallback(() => {
    Promise.all([
      apiFetch<Project>(`/projects/${projectId}/`),
      apiFetch<unknown>(`/tasks/?project=${projectId}`),
      apiFetch<unknown>("/users/"),
    ])
      .then(([p, t, u]) => {
        setLoadError(null);
        setProject(p);
        const loaded = normalizeList<Task>(t);
        setTasks(loaded);
        setTeamMembers(normalizeList<User>(u));
        // Open the ticket named by ?task=<id> (from Pulse or a notification) on the first load only.
        if (!deepLinkHandledRef.current) {
          deepLinkHandledRef.current = true;
          const linked = new URLSearchParams(window.location.search).get("task");
          const match = linked ? loaded.find((item) => item.id === Number(linked)) : undefined;
          if (match) setSelected(match);
        }
      })
      .catch((err) => {
        console.error("Error loading project board:", err);
        setLoadError(err);
      })
      .finally(() => setLoading(false));
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  /** Keeps the board current with its open ticket. A late answer must not open a closed one again. */
  const showTicket = useCallback((updated: Task) => {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setSelected((open) => (open?.id === updated.id ? updated : open));
  }, []);

  async function moveTask(task: Task, toStatus: TaskStatus) {
    if (task.status === toStatus) return;

    // Snapshot for rollback
    const previousTasks = [...tasks];

    // Optimistic UI update
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: toStatus } : t))
    );

    try {
      await apiFetch<Task>(`/tasks/${task.id}/`, {
        method: "PATCH",
        body: { status: toStatus },
      });
      toast.success(`Ticket moved to ${TASK_STATUS_LABELS[toStatus]}`);
    } catch (err) {
      // Instant rollback
      setTasks(previousTasks);
      toast.error(`The ticket was not moved: ${getErrorMessage(err)}`);
    }
  }

  const filteredTasks = tasks.filter(
    (t) =>
      (!filter.search || t.title.toLowerCase().includes(filter.search.toLowerCase())) &&
      (filter.assignee === "all" || String(t.assignee) === filter.assignee) &&
      (filter.priority === "all" || t.priority === filter.priority) &&
      (filter.type === "all" || t.task_type === filter.type)
  );

  if (loading) {
    return <KanbanSkeleton />;
  }
  if (!project) return <NoProject error={loadError} onRetry={load} />;

  const closeDialog = () => setOpenDialog(null);
  const closeAndReload = () => {
    closeDialog();
    load();
  };

  return (
    <>
      <PageHeader
        back={{ href: "/projects", label: "Projects" }}
        title={project.name}
        description={
          <>
            {project.description && <p>{project.description}</p>}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <ProjectStatusDot status={project.status} />
              {project.github_repo && <RepositoryLink repo={project.github_repo} />}
            </div>
          </>
        }
        actions={
          <>
            <Menu
              label="More"
              icon={Ellipsis}
              items={[
                { label: "Plan your day in Pulse", hint: "Your own work on this project", icon: Timer, href: `/pulse?project=${projectId}` },
                { label: "GitHub repository", hint: project.github_repo ? "Set up the linked one" : "Make one for this project", icon: FolderGit2, onSelect: () => setOpenDialog("repository") },
                { label: "Watch the agents", hint: "What they say and do now", icon: Radio, onSelect: () => setOpenDialog("feed") },
                { label: ingestingRag ? "Agents are reading it…" : "Let agents read the project", hint: "So that they can look things up in it", icon: BookOpen, onSelect: handleIngestRag, disabled: ingestingRag },
              ]}
            />
            <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpenDialog("plan")}>
              <Sparkles className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span>Plan with AI</span>
            </Button>
            <Button aria-haspopup="dialog" aria-label="Create new ticket" onClick={() => setNewTicketIn("todo")}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New ticket</span>
            </Button>
          </>
        }
      />

      {tasks.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="Write the first ticket"
          text="One ticket is one thing that has to be done. It starts in To do and goes from stage to stage until it is done."
        >
          <Button onClick={() => setNewTicketIn("todo")}>Write a ticket</Button>
        </EmptyState>
      ) : (
        <>
          <BoardFilters value={filter} onChange={setFilter} people={teamMembers} />
          <Board tickets={filteredTasks} onOpen={setSelected} onMove={moveTask} onAdd={setNewTicketIn} />
        </>
      )}

      {newTicketIn && (
        <NewTicketDialog
          projectId={projectId}
          stage={newTicketIn}
          people={teamMembers}
          onClose={() => setNewTicketIn(null)}
          onCreated={(created) => {
            setTasks((prev) => [...prev, created]);
            setNewTicketIn(null);
            load();
          }}
        />
      )}
      {selected && (
        <TaskDetailPanel
          task={selected}
          hasRepository={Boolean(project.github_repo)}
          teamMembers={teamMembers}
          currentUserRole={user?.role}
          onClose={() => setSelected(null)}
          onChanged={showTicket}
        />
      )}
      {openDialog === "plan" && <PlanDialog projectId={projectId} onClose={closeDialog} onPlanned={closeAndReload} />}
      {openDialog === "repository" && <RepositoryDialog project={project} onClose={closeDialog} onDone={closeAndReload} />}
      {openDialog === "feed" && <LiveFeedDialog projectId={projectId} projectName={project.name} onClose={closeDialog} />}
    </>
  );
}

function NoProject({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
    return (
      <EmptyState
        icon={FolderX}
        title="This project is not here"
        text="It was deleted, or you have not been added to it. An owner or admin of the workspace can add you."
      >
        <Link href="/projects" className={buttonVariants({ variant: "secondary" })}>
          Go to your projects
        </Link>
      </EmptyState>
    );
  }
  return <LoadError what="This project" onRetry={onRetry} />;
}

type TicketTab = "contract" | "comments" | "activity" | "agents" | "pulse";

const FOCUS_DONE = { pause: "Paused", resume: "The clock is running again", complete: "Done. Your time is in Pulse." };

function TaskDetailPanel({
  task,
  hasRepository,
  teamMembers,
  currentUserRole,
  onClose,
  onChanged,
}: {
  task: Task;
  hasRepository: boolean;
  teamMembers: User[];
  currentUserRole?: string;
  onClose: () => void;
  onChanged: (t: Task) => void;
}) {
  const [comment, setComment] = useState("");
  const [detail, setDetail] = useState<Task>(task);
  const [activeTab, setActiveTab] = useState<TicketTab>("comments");
  const [posting, setPosting] = useState(false);
  const [traces, setTraces] = useState<AgentExecutionTrace[]>([]);
  const [pulsePlanItem, setPulsePlanItem] = useState<PulsePlanItem | null>(null);
  const [pulseSession, setPulseSession] = useState<PulseFocusSession | null>(null);
  const [planningBlock, setPlanningBlock] = useState<PulseTimeBlock | null>(null);
  const [pulseElapsed, setPulseElapsed] = useState(0);

  const fetchPulseStatus = useCallback(async () => {
    const today = new Date().toISOString().slice(0, 10);
    const dash = await getPulseDashboard(today, task.project);
    return { dash, planned: dash.plan_items.find((item) => item.task === task.id) || null };
  }, [task.id, task.project]);

  const applyPulseStatus = useCallback(
    ({ dash, planned }: Awaited<ReturnType<typeof fetchPulseStatus>>) => {
      setPulsePlanItem(planned);
      if (dash.current_session && (dash.current_session.task_id === task.id || dash.current_session.plan_item === planned?.id)) {
        setPulseSession(dash.current_session);
        setPulseElapsed(dash.current_session.elapsed_seconds || 0);
      } else {
        setPulseSession(null);
      }
    },
    [task.id]
  );

  const loadPulseStatus = useCallback(async () => {
    try {
      applyPulseStatus(await fetchPulseStatus());
    } catch {
      // Ignore if pulse is unreachable
    }
  }, [fetchPulseStatus, applyPulseStatus]);

  useEffect(() => {
    let cancelled = false;
    fetchPulseStatus()
      .then((status) => {
        if (!cancelled) applyPulseStatus(status);
      })
      .catch(() => {
        // Ignore if pulse is unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPulseStatus, applyPulseStatus]);

  useEffect(() => {
    if (pulseSession?.status !== "active") return;
    const interval = window.setInterval(() => {
      setPulseElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [pulseSession?.status]);

  async function handlePlanInPulse(block: PulseTimeBlock) {
    setPlanningBlock(block);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await createPulsePlanItem({
        task: task.id,
        date: today,
        time_block: block,
        position: 0,
      });
      toast.success(`Planned for this ${block}`);
      await loadPulseStatus();
    } catch (err) {
      toast.error("The ticket was not planned: " + getErrorMessage(err));
    } finally {
      setPlanningBlock(null);
    }
  }

  async function handleStartTaskFocus() {
    try {
      const started = await startPulseFocus({ task: task.id });
      setPulseSession(started);
      setPulseElapsed(started.elapsed_seconds || 0);
      toast.success("The clock is running", {
        action: {
          label: "Open Pulse",
          onClick: () => window.open(`/pulse?project=${task.project}`, "_blank"),
        },
      });
      await loadPulseStatus();
    } catch (err) {
      toast.error("The clock did not start: " + getErrorMessage(err));
    }
  }

  async function handleUpdateFocus(action: "pause" | "resume" | "complete") {
    if (!pulseSession) return;
    try {
      const updated = await updatePulseFocus(pulseSession.id, action);
      setPulseSession(action === "complete" ? null : updated);
      toast.success(FOCUS_DONE[action]);
      await loadPulseStatus();
    } catch (err) {
      toast.error("The clock did not change: " + getErrorMessage(err));
    }
  }
  const [runningSwarm, setRunningSwarm] = useState(false);
  const [runningChain, setRunningChain] = useState(false);
  const [liveEvents, setLiveEvents] = useState<AgentEvent[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [activeTokens, setActiveTokens] = useState("");
  const [activeAgent, setActiveAgent] = useState<{ name: string; role: string } | null>(null);
  const [activeTool, setActiveTool] = useState<{ name: string; args?: unknown; status: string } | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<ToolConfirmationRequest | null>(null);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const followerRef = useRef<AgentFollower | null>(null);

  const [decisionBusy, setDecisionBusy] = useState(false);
  const { user } = useAuth();
  const router = useRouter();

  // A pending release is shown whether it arrived on the live stream or was waiting
  // before this page was opened.
  useEffect(() => {
    let cancelled = false;
    listApprovals({ taskId: task.id, status: "pending" })
      .then((approvals) => {
        const release = approvals.find((a) => a.kind === "release");
        if (!cancelled && release) {
          setPendingConfirmation(
            approvalToConfirmation({
              id: release.id,
              title: release.title,
              description: release.description,
              danger_level: release.danger_level,
              tool_args: {
                branch: release.branch,
                head_sha: release.head_sha,
                repo: release.repo,
                pr_url: release.pr_url,
              },
            })
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [task.id]);

  const canDecideReleases = Boolean(
    user && !user.is_ai_agent && (user.role === "ceo" || user.role === "admin")
  );

  /**
   * Sends the decision to the server. Nothing is claimed here: the merge and the
   * deployment report themselves through the agent event stream.
   */
  const resolveConfirmation = async (approved: boolean, feedback?: string) => {
    if (!pendingConfirmation) return;
    const req = pendingConfirmation;
    if (!req.approvalId) {
      toast.error("This action has no approval on the server and cannot be decided here.");
      return;
    }
    const reason = (feedback || "").trim();
    if (!approved && !reason) {
      toast.error("A reason is required to reject a release.");
      return;
    }

    setDecisionBusy(true);
    try {
      if (approved) {
        await approveRelease(req.approvalId, reason);
        toast.success("Release approved. It is being merged.");
      } else {
        await rejectRelease(req.approvalId, reason);
        toast.success("Release rejected.");
      }
      setPendingConfirmation(null);
      setShowConfirmation(false);
      followerRef.current?.wake();
      refresh();
    } catch (error) {
      toast.error(apiErrorDetail(error, "The decision could not be recorded."));
    } finally {
      setDecisionBusy(false);
    }
  };

  const refresh = useCallback(() => {
    apiFetch<Task>(`/tasks/${task.id}/`)
      .then((current) => {
        setDetail(current);
        onChanged(current);
      })
      .catch(() => {});
    getAgentTraces(task.id).then(setTraces).catch(() => {});
  }, [task.id, onChanged]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Follow the agents at work on this ticket, after the events already recorded
  useEffect(() => {
    function showNobodyWorks() {
      setIsStreaming(false);
      setStreamingStatus(null);
      setActiveTokens("");
      setActiveTool(null);
    }

    const follower = followAgentEvents(
      { taskId: task.id },
      {
        onHistory: (events) => {
          if (events.length > 0) setLiveEvents(events);
        },
        onEvent: (event) => {
          setLiveEvents((prev) => {
            if (prev.some((e) => e.id === event.id)) return prev;
            return [...prev, event].slice(-100);
          });

          if (event.sender_name) {
            setActiveAgent({ name: event.sender_name, role: event.sender_role });
          }

          if (
            event.event_type === "thought" ||
            event.event_type === "tool_call" ||
            event.event_type === "progress" ||
            event.event_type === "started"
          ) {
            setIsStreaming(true);
            setStreamingStatus(event.message || "Thinking...");
            if (event.event_type === "thought") {
              setActiveTokens(event.message);
            } else if (event.event_type === "tool_call") {
              setActiveTool({
                name: String(event.metadata?.tool_name || "Tool"),
                args: event.metadata?.tool_args,
                status: "running",
              });
            }
          }
          if (event.metadata?.requires_confirmation && event.metadata?.approval_id) {
            // The release gate emits this as a `blocked` event, not a tool call.
            // The agents are done until someone decides, so show what they did.
            refresh();
            setPendingConfirmation(approvalToConfirmation({
              id: Number(event.metadata.approval_id),
              title: String(event.metadata.confirmation_title || "Approve release"),
              description: String(
                event.metadata.confirmation_description || event.message || "Human approval required."
              ),
              danger_level: String(event.metadata.danger_level || "high"),
              tool_args: (event.metadata.tool_args as Record<string, unknown>) || {},
            }));
          }
          if (event.event_type === "completed" || event.event_type === "failed") {
            showNobodyWorks();
            refresh();
            if (event.event_type === "completed") {
              toast.success(`${event.sender_name || "The PM agent"} is done.`);
            }
          }
        },
        onIdle: showNobodyWorks,
      }
    );
    followerRef.current = follower;
    return () => follower.stop();
  }, [task.id, refresh]);

  async function updateField(patch: Partial<Task>) {
    const updated = await apiFetch<Task>(`/tasks/${task.id}/`, {
      method: "PATCH",
      body: patch,
    });
    setDetail(updated);
    onChanged(updated);
  }

  // A ticket assigned to a custom agent runs that agent; any other ticket runs the swarm.
  const customAgent = assignedCustomAgent(teamMembers, detail.assignee);
  // The swarm writes code; a custom agent may not need to, so the server decides for those.
  const canRun = hasRepository || Boolean(customAgent);

  async function handleRunSwarm() {
    setRunningSwarm(true);
    setIsStreaming(true);
    setStreamingStatus(customAgent ? "Queued..." : "Starting the agents...");
    try {
      const result = await dispatchAgentSwarm(detail.id);
      followerRef.current?.wake();
      setTraces((current) => [result.trace, ...current]);
      setActiveTab("agents");
      toast.success(
        `${customAgent?.name ?? "Swarm"} queued. You can follow it under Agent work.`,
      );
    } catch (err) {
      toast.error(
        apiErrorDetail(err, "The run could not be started."),
        hasRepository || isTooMany(err) || isRefused(err)
          ? undefined
          : { action: { label: "Connect GitHub", onClick: () => router.push(CONNECT_GITHUB_HREF) } }
      );
      setIsStreaming(false);
    } finally {
      setRunningSwarm(false);
    }
  }

  async function handleRunSwarmChain() {
    setRunningChain(true);
    setIsStreaming(true);
    setStreamingStatus("Starting the chain...");
    try {
      const res = await executeSwarmChain(detail.id, comment.trim());
      followerRef.current?.wake();
      setTraces((current) => [res.trace, ...current]);
      setActiveTab("agents");
      setComment("");
      toast.success("The chain is queued. You can follow it under Agent work.");
    } catch (err) {
      toast.error("The chain could not be started: " + getErrorMessage(err));
      setIsStreaming(false);
    } finally {
      setRunningChain(false);
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    setPosting(true);
    try {
      const res = await apiFetch<TaskCommentResponse>(`/tasks/${task.id}/comments/`, {
        method: "POST",
        body: { body: comment },
      });
      const updated = await apiFetch<Task>(`/tasks/${task.id}/`);
      setDetail(updated);
      onChanged(updated);
      getAgentTraces(task.id).then(setTraces);
      setComment("");
      if (res.agent_replies && res.agent_replies.length > 0) {
        const agentName = res.agent_replies[0].agent_name || "AI agent";
        toast.success(`${agentName} answered. The ticket is in ${TASK_STATUS_LABELS[updated.status]}.`);
      } else if (res.agent_run) {
        setTraces((current) => [res.agent_run!, ...current.filter((trace) => trace.id !== res.agent_run!.id)]);
        setIsStreaming(true);
        setStreamingStatus("Queued...");
        followerRef.current?.wake();
        toast.success("The agent has your message. Its answer appears in the comments.");
      } else {
        toast.success("Comment added");
      }
    } catch (err) {
      toast.error("The comment was not added: " + getErrorMessage(err));
    } finally {
      setPosting(false);
    }
  }

  async function handleQaValidate() {
    try {
      const res = await apiFetch<Task>(`/tasks/${task.id}/qa_validate/`, { method: "POST" });
      setDetail(res);
      onChanged(res);
      toast.success("Approved. The ticket is done.");
    } catch {
      toast.error("The ticket could not be approved.");
    }
  }

  async function handleQaReject(reason: string): Promise<boolean> {
    try {
      const res = await apiFetch<Task>(`/tasks/${task.id}/qa_reject/`, {
        method: "POST",
        body: { reason },
      });
      setDetail(res);
      onChanged(res);
      toast.success("Sent back to In progress, with your reason");
      return true;
    } catch {
      toast.error("The ticket could not be sent back.");
      return false;
    }
  }

  const canPerformQa =
    currentUserRole === "qa" ||
    currentUserRole === "tech_lead" ||
    currentUserRole === "ceo" ||
    currentUserRole === "admin";

  const terminal = (showIfEmpty: boolean) => (
    <AgentReasoningTerminal
      events={liveEvents}
      isStreaming={isStreaming}
      activeTokens={activeTokens}
      activeAgent={activeAgent}
      activeTool={activeTool}
      showIfEmpty={showIfEmpty}
      onClear={() => setLiveEvents([])}
    />
  );
  const change = (patch: Partial<Task>) => {
    updateField(patch).catch((err) => toast.error(getErrorMessage(err)));
  };
  const tabs: { value: TicketTab; label: string }[] = [
    { value: "comments", label: `Comments (${detail.comments?.length || 0})` },
    { value: "contract", label: `Criteria (${detail.validation_contract?.length || 0})` },
    { value: "activity", label: "History" },
    { value: "agents", label: `Agent work (${traces.length})` },
    { value: "pulse", label: pulseSession?.status === "active" ? "My time, running" : "My time" },
  ];

  return (
    <Drawer isOpen onClose={onClose} label={`Ticket: ${detail.title}`}>
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-x-3">
            <span className="text-caption tabular-nums text-ink-muted">Ticket {detail.id}</span>
            <TaskTypeMark type={detail.task_type || "task"} />
            <PriorityMark priority={detail.priority || "medium"} />
          </div>
          <h2 className="break-words text-xl font-bold">{detail.title}</h2>
        </div>
        <Button variant="ghost" size="icon" className="-mr-2 text-ink-muted" aria-label="Close ticket" onClick={onClose}>
          <X className="h-5 w-5" aria-hidden="true" />
        </Button>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5 sm:px-6">
        <StageTrack label="Stage of this ticket" stages={STAGES} value={detail.status} onChange={(status) => change({ status })} />

        {pendingConfirmation && (
          <ReleaseNotice title={pendingConfirmation.title} canDecide={canDecideReleases} onOpen={() => setShowConfirmation(true)} />
        )}
        {detail.qa_rejected && <QaNote reason={detail.qa_rejection_reason} />}
        {detail.status === "qa" && canPerformQa && <QaDecision onApprove={handleQaValidate} onReject={handleQaReject} />}

        {detail.description && <p className="max-w-[68ch] whitespace-pre-wrap break-words text-sm text-ink">{detail.description}</p>}
        <TicketFacts ticket={detail} people={teamMembers} onChange={change} />

        <AgentsBox
          hasRepository={hasRepository}
          agentName={customAgent?.name}
          canRun={canRun}
          isRunning={runningSwarm}
          isRunningChain={runningChain}
          onRun={handleRunSwarm}
          onRunChain={handleRunSwarmChain}
          working={isStreaming ? (streamingStatus ?? "") : null}
          onWatch={() => setActiveTab("agents")}
        >
          {customAgent && (
            <BotHandoffPanel
              key={detail.id}
              taskId={detail.id}
              agentName={customAgent.name}
              commentCount={detail.comments?.length ?? 0}
              ticketTitle={detail.title}
              ticketDescription={detail.description ?? ""}
            />
          )}
        </AgentsBox>

        <div>
          <TabBar label="Parts of the ticket" items={tabs} value={activeTab} onChange={setActiveTab} />
          <div className="pt-5">
            {activeTab === "comments" && (
              <div className="space-y-5">
                <CommentList comments={detail.comments ?? []} />
                {isStreaming && terminal(false)}
                <PromptBox value={comment} onChange={setComment} onSubmit={addComment} isPosting={posting} />
              </div>
            )}
            {activeTab === "contract" && (
              <TicketCriteria ticket={detail} onScore={(score) => change({ contract_compliance_score: score })} />
            )}
            {activeTab === "activity" && <TicketHistory items={detail.activities ?? []} />}
            {activeTab === "agents" && (
              <AgentWork ticket={detail} run={traces[0] ?? null} canRun={canRun}>
                {terminal(traces.length > 0)}
              </AgentWork>
            )}
            {activeTab === "pulse" && (
              <PulsePlan
                projectId={detail.project}
                session={pulseSession}
                elapsed={pulseElapsed}
                plan={pulsePlanItem}
                saving={planningBlock}
                onStart={handleStartTaskFocus}
                onUpdate={handleUpdateFocus}
                onPlan={handlePlanInPulse}
              />
            )}
          </div>
        </div>
      </div>

      {pendingConfirmation && showConfirmation && (
        <AgentToolConfirmationModal
          request={pendingConfirmation}
          canDecide={canDecideReleases}
          busy={decisionBusy}
          onClose={() => setShowConfirmation(false)}
          onResolve={(approved, feedback) => {
            void resolveConfirmation(approved, feedback);
          }}
        />
      )}
    </Drawer>
  );
}
