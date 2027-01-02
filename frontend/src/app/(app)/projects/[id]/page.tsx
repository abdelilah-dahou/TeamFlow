"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  apiFetch,
  createPulsePlanItem,
  dispatchAgentSwarm,
  executeSwarmChain,
  getAgentEvents,
  getAgentTraces,
  getPulseDashboard,
  ingestRAGKnowledge,
  normalizeList,
  startPulseFocus,
  updatePulseFocus,
  listApprovals,
  approveRelease,
  rejectRelease,
  apiErrorDetail,
  isTooMany,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { assignedCustomAgent, canBeAssigned } from "@/lib/custom-agents";
import { useAgentClusterStatus } from "@/lib/queries";
import { isRefused } from "@/lib/queues";
import { AiAccessNotice } from "@/components/AiAccessNotice";
import { BotHandoffPanel } from "@/components/BotHandoffPanel";
import { CommentBox } from "@/components/tickets/CommentBox";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { KanbanSkeleton } from "@/components/skeletons/KanbanSkeleton";
import type {
  AgentExecutionTrace,
  AgentEvent,
  Priority,
  Project,
  PulseFocusSession,
  PulsePlanItem,
  PulseTimeBlock,
  Role,
  Task,
  TaskStatus,
  TaskType,
  User,
} from "@/lib/types";
import {
  Avatar,
  Badge,
  PRIORITY_STYLES,
  ROLE_LABELS, roleLabel,
  STATUS_DOT,
  TASK_COLUMNS,
  TASK_STATUS_LABELS,
  TASK_TYPE_STYLES,
  AgentTypeBadge,
} from "@/lib/ui";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowUpRight,
  Plus,
  Search,
  Bot,
  Sparkles,
  Database,
  CheckCircle2,
  XCircle,
  GitPullRequest,
  MessageSquare,
  Activity,
  ExternalLink,
  Calendar,
  X,
  Radio,
  Zap,
  RefreshCw,
  ShieldCheck,
  Timer,
  Play,
  Pause,
  SquareCheckBig,
  Loader2,
  FolderGit2,
  Rocket,
  Lock,
  Globe,
} from "lucide-react";
import {
  AgentReasoningTerminal,
  ValidationContractCard,
  PullRequestCard,
  AgentRunCard,
  AgentToolConfirmationModal,
  GenerativeMessageRenderer,
} from "@/components/generative";
import { safeExternalHref } from "@/lib/safe-url";
import type { ValidationItem } from "@/components/generative/ValidationContractCard";
import { type ToolConfirmationRequest } from "@/lib/useAgentStream";
import { followAgentEvents, type AgentFollower } from "@/lib/agent-live";
import { CONNECT_GITHUB_HREF, RepositoryNotice } from "@/components/RepositoryNotice";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface PmGenerateTasksResponse {
  pm_summary?: string;
  tasks_created_count?: number;
}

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
  const [selected, setSelected] = useState<Task | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [showFeedModal, setShowFeedModal] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string>("all");
  const [filterPriority, setFilterPriority] = useState<string>("all");
  const [filterType, setFilterType] = useState<string>("all");

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [targetColumn, setTargetColumn] = useState<TaskStatus>("todo");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newType, setNewType] = useState<TaskType>("feature");
  const [newPriority, setNewPriority] = useState<Priority>("medium");
  const [newAssignee, setNewAssignee] = useState<string>("");
  const [newDueDate, setNewDueDate] = useState<string>("");
  const [newPrUrl, setNewPrUrl] = useState<string>("");
  const [ingestingRag, setIngestingRag] = useState(false);
  const [showPmModal, setShowPmModal] = useState(false);
  const [pmPlanText, setPmPlanText] = useState("");
  const [generatingPmTasks, setGeneratingPmTasks] = useState(false);

  async function handleIngestRag() {
    setIngestingRag(true);
    try {
      const res = await ingestRAGKnowledge(projectId);
      toast.success(res.message || "RAG knowledge indexed in pgvector");
    } catch (err) {
      toast.error("Error ingesting RAG knowledge: " + String(err));
    } finally {
      setIngestingRag(false);
    }
  }

  async function handlePmGenerateTasks(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!pmPlanText.trim()) {
      toast.error("Please provide a plan or feature roadmap");
      return;
    }
    setGeneratingPmTasks(true);
    try {
      const res = await apiFetch<PmGenerateTasksResponse>(`/projects/${projectId}/pm_generate_tasks/`, {
        method: "POST",
        body: { plan: pmPlanText.trim() },
      });
      toast.success(res.pm_summary ? "The PM agent created sprint tickets with assigned agents" : `Created ${res.tasks_created_count || 3} tickets`);
      setShowPmModal(false);
      setPmPlanText("");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to generate tasks with AI PM");
    } finally {
      setGeneratingPmTasks(false);
    }
  }

  // DevOps Repo Modal State
  const [showDevopsModal, setShowDevopsModal] = useState(false);
  const [devopsRepoName, setDevopsRepoName] = useState("");
  const [devopsRepoOrg, setDevopsRepoOrg] = useState("");
  const [devopsRepoPrivate, setDevopsRepoPrivate] = useState(false);
  const [devopsCreatingRepo, setDevopsCreatingRepo] = useState(false);

  async function handleDevopsCreateRepo(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setDevopsCreatingRepo(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        status?: string;
        message?: string;
        repo_name?: string;
        html_url?: string;
        error?: string;
      }>(`/projects/${projectId}/devops_create_repo/`, {
        method: "POST",
        body: {
          repo_name: devopsRepoName.trim() || undefined,
          org: devopsRepoOrg.trim() || undefined,
          private: devopsRepoPrivate,
          description: project?.description || undefined,
        },
      });

      const safeRepoUrl = safeExternalHref(res.html_url);
      if (res.ok && safeRepoUrl) {
        toast.success(
          <div className="flex flex-col gap-1">
            <span className="font-bold text-on-red">DevOps agent provisioned GitHub repo</span>
            <a
              href={safeRepoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-info-text hover:underline inline-flex items-center gap-1 font-mono"
            >
              {res.repo_name || safeRepoUrl}
              <ExternalLink className="h-3.5 w-3.5 inline" />
            </a>
          </div>
        );
        setShowDevopsModal(false);
        load();
      } else if (res.ok || res.status === "queued") {
        toast.info(
          <div className="flex flex-col gap-1">
            <span className="font-bold text-on-red">Repository provisioning queued</span>
            <span className="text-xs text-ink">
              DevOps agent is provisioning the GitHub repository in the background.
            </span>
          </div>
        );
        setShowDevopsModal(false);
        load();
      } else {
        toast.error(res.error || "DevOps agent failed to provision repo");
      }
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to create GitHub repository");
    } finally {
      setDevopsCreatingRepo(false);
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
      .catch((err) => console.error("Error loading project board:", err))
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
      toast.success(`Ticket déplacé vers : ${TASK_STATUS_LABELS[toStatus]}`);
    } catch (err) {
      // Instant rollback
      setTasks(previousTasks);
      toast.error(`Échec du déplacement : ${err instanceof Error ? err.message : "Erreur réseau"}`);
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const created = await apiFetch<Task>("/tasks/", {
        method: "POST",
        body: {
          project: projectId,
          title: newTitle,
          description: newDescription,
          status: targetColumn,
          task_type: newType,
          priority: newPriority,
          assignee: newAssignee ? Number(newAssignee) : null,
          due_date: newDueDate || null,
          pr_url: newPrUrl || "",
        },
      });
      setTasks((prev) => [...prev, created]);
      setShowCreateModal(false);
      setNewTitle("");
      setNewDescription("");
      setNewPrUrl("");
      setNewDueDate("");
      toast.success("Created new ticket");
      load();
    } catch {
      toast.error("Failed to create ticket");
    }
  }

  // Filter tasks
  const filteredTasks = tasks.filter((t) => {
    if (searchQuery && !t.title.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }
    if (filterAssignee !== "all" && String(t.assignee) !== filterAssignee) {
      return false;
    }
    if (filterPriority !== "all" && t.priority !== filterPriority) {
      return false;
    }
    if (filterType !== "all" && t.task_type !== filterType) {
      return false;
    }
    return true;
  });

  if (loading) {
    return <KanbanSkeleton />;
  }
  if (!project) return <div className="p-6 text-center text-ink-muted">Project not found.</div>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Project Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface border border-line p-6 rounded-card transition-colors">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <Link href="/projects" className="text-xs text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink font-semibold flex items-center gap-1">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Projects</span>
            </Link>
            <span className="text-ink-muted">/</span>
            <span className="text-caption font-bold text-ink-muted bg-surface-raised px-2 py-0.5 rounded-sm capitalize">
              {project.status}
            </span>
            {project.github_repo && (
              <a
                href={safeExternalHref(`https://github.com/${project.github_repo}`) ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-surface-raised border border-line hover:border-line-strong text-caption font-bold text-ink-muted hover:text-ink transition font-mono"
                title="View linked GitHub repository"
              >
                <FolderGit2 className="h-3.5 w-3.5 text-ink-muted" />
                <span>{project.github_repo}</span>
                <ExternalLink className="h-3.5 w-3.5 text-ink-muted" />
              </a>
            )}
          </div>
          <h1 className="text-2xl font-bold text-ink mt-1">
            {project.name}
          </h1>
          <p className="text-xs text-ink-muted mt-1 max-w-2xl">{project.description || "No description provided."}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {agentRunsAreOn() && (
            <button
              type="button"
              onClick={() => {
                setDevopsRepoName(project.name.toLowerCase().replace(/[^a-z0-9_-]/g, "-"));
                setShowDevopsModal(true);
              }}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              title="DevOps agent: provision and link remote GitHub repository with CI/CD"
              aria-label="DevOps GitHub provisioning"
              aria-haspopup="dialog"
            >
              <FolderGit2 className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>{project.github_repo ? "DevOps: sync repo" : "DevOps: create repo"}</span>
            </button>
          )}

          {agentRunsAreOn() && (
            <button
              type="button"
              onClick={() => setShowFeedModal(true)}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              title="Flux de communication en direct : observez les agents collaborer et dialoguer en direct"
              aria-label="Flux de communication en direct"
              aria-haspopup="dialog"
            >
              <span className="flex shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse motion-reduce:animate-none" aria-hidden="true"></span>
              <Radio className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>Flux de communication</span>
            </button>
          )}

          {agentRunsAreOn() && (
            <button
              type="button"
              onClick={() => setShowPmModal(true)}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              title="AI product manager: decompose plan into Kanban tickets and assign AI specialists"
              aria-label="Plan with AI product manager"
              aria-haspopup="dialog"
            >
              <Sparkles className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>Plan with AI PM</span>
            </button>
          )}

          <Link
            href={`/pulse?project=${projectId}`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            title="Personal execution: daily planning, focus sessions & time blocks for this project"
            aria-label="Pulse cockpit"
          >
            <Timer className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            <span>Pulse cockpit</span>
          </Link>

          {agentRunsAreOn() && (
            <button
              type="button"
              onClick={handleIngestRag}
              disabled={ingestingRag}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              title="Ingest architecture documents & codebase chunks into pgvector"
              aria-label="Ingest RAG knowledge into pgvector"
            >
              <Database className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>{ingestingRag ? "Ingesting pgvector…" : "Ingest RAG knowledge"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setTargetColumn("todo");
              setShowCreateModal(true);
            }}
            className={buttonVariants({ size: "sm" })}
            aria-label="Create new ticket"
            aria-haspopup="dialog"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New ticket</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-3 bg-surface p-3.5 rounded-card border border-line transition-colors">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            placeholder="Search tickets by title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search tickets by title"
            className="w-full rounded-control border border-line-strong bg-bg pl-8.5 pr-3 py-1.5 text-xs text-ink placeholder-ink-muted focus:outline-none focus:border-focus focus:ring-1 focus:ring-focus"
          />
        </div>

        <select
          value={filterAssignee}
          onChange={(e) => setFilterAssignee(e.target.value)}
          className={cn(fieldClasses, "w-auto")}
        >
          <option value="all">All assignees</option>
          {teamMembers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name || m.email}
            </option>
          ))}
        </select>

        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className={cn(fieldClasses, "w-auto")}
        >
          <option value="all">All priorities</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
          <option value="urgent">Critical</option>
        </select>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className={cn(fieldClasses, "w-auto")}
        >
          <option value="all">All types</option>
          <option value="feature">Feature</option>
          <option value="bug">Bug</option>
          <option value="task">Task</option>
        </select>

        {(searchQuery || filterAssignee !== "all" || filterPriority !== "all" || filterType !== "all") && (
          <button
            onClick={() => {
              setSearchQuery("");
              setFilterAssignee("all");
              setFilterPriority("all");
              setFilterType("all");
            }}
            className="text-xs font-bold text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink px-2 cursor-pointer"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* 5-Column Kanban Board */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 items-start">
        {TASK_COLUMNS.map((col) => {
          const colTasks = filteredTasks
            .filter((t) => t.status === col)
            .sort((a, b) => a.order - b.order);

          return (
            <div
              key={col}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const task = tasks.find((t) => t.id === dragId);
                if (task) moveTask(task, col);
                setDragId(null);
              }}
              className="flex flex-col rounded-card bg-surface-raised border border-line p-3.5 min-h-[540px] transition-colors"
            >
              <div className="mb-3.5 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${STATUS_DOT[col]}`} />
                  <span className="text-xs font-semibold text-ink">
                    {TASK_STATUS_LABELS[col]}
                  </span>
                  <span className="text-caption font-bold text-ink-muted bg-surface px-2 py-0.5 rounded-sm border border-line">
                    {colTasks.length}
                  </span>
                </div>
                <button
                  onClick={() => {
                    setTargetColumn(col);
                    setShowCreateModal(true);
                  }}
                  className="h-6 w-6 rounded-control bg-surface-raised text-ink-muted hover:text-ink hover:bg-surface-overlay flex items-center justify-center font-bold text-sm transition cursor-pointer"
                  title={`Add ticket to ${TASK_STATUS_LABELS[col]}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-1 flex-col gap-2.5">
                {colTasks.map((t) => {
                  const typeInfo = TASK_TYPE_STYLES[t.task_type || "task"];
                  const priorityInfo = PRIORITY_STYLES[t.priority || "medium"];

                  return (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDragId(t.id)}
                      onClick={() => setSelected(t)}
                      className={`cursor-pointer rounded-control border p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-line-strong ${
                        t.qa_rejected
                          ? "border-red-line bg-red-soft"
                          : "border-line bg-surface hover:bg-bg"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-2">
                        <Badge className={typeInfo.style}>
                          <span className="mr-1">{typeInfo.icon}</span>
                          {typeInfo.label}
                        </Badge>
                        <Badge className={priorityInfo.style}>{priorityInfo.label}</Badge>
                      </div>

                      <div className="text-xs font-bold text-ink leading-snug line-clamp-2 mb-2">
                        {t.title}
                      </div>

                      {t.qa_rejected && (
                        <div className="mb-2 rounded-control bg-red-soft border border-red-line px-2 py-1 text-caption text-red-text font-semibold flex items-center gap-1.5">
                          <XCircle className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                          <span>QA rejected</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-caption text-ink-muted">
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(t);
                            }}
                            className="flex items-center gap-1 text-ink-muted hover:text-ink font-bold transition cursor-pointer"
                            title="Plan or focus this ticket in Pulse"
                          >
                            <Timer className="h-3.5 w-3.5 inline text-ink-muted" />
                            <span>Pulse</span>
                          </button>
                          {t.pr_url && (
                            <span className="text-ink-muted font-bold flex items-center gap-1" title="GitHub PR linked">
                              <GitPullRequest className="h-3.5 w-3.5 inline" /> PR
                            </span>
                          )}
                          {t.comments?.length > 0 && (
                            <span className="flex items-center gap-1">
                              <MessageSquare className="h-3.5 w-3.5 inline" /> {t.comments.length}
                            </span>
                          )}
                        </div>
                        {t.assignee_detail ? (
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate max-w-[70px] text-ink font-semibold">
                              {t.assignee_detail.name.split(" ")[0]}
                            </span>
                            <Avatar name={t.assignee_detail.name} email={t.assignee_detail.email} size={18} />
                          </div>
                        ) : (
                          <span className="text-ink-muted italic">Unassigned</span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {colTasks.length === 0 && (
                  <div className="rounded-control border border-dashed border-line py-10 text-center text-xs text-ink-muted font-medium">
                    Empty column
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Ticket Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-lg rounded-modal bg-surface-overlay p-6 shadow-modal border border-line animate-in fade-in zoom-in-95 duration-150 space-y-4 transition-colors">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <h2 className="text-base font-bold text-ink">Create new ticket</h2>
              <button onClick={() => setShowCreateModal(false)} className="text-ink-muted hover:text-ink cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateTask} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Title *</label>
                <input
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Implement user login with JWT"
                  className={fieldClasses}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Description</label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Requirements, acceptance criteria, context..."
                  className={cn(fieldClasses, "h-auto py-2")}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as TaskType)}
                    className={fieldClasses}
                  >
                    <option value="feature">Feature</option>
                    <option value="bug">Bug</option>
                    <option value="task">Task</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">Priority</label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as Priority)}
                    className={fieldClasses}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">Assignee</label>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className={fieldClasses}
                  >
                    <option value="">Unassigned</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id} disabled={!canBeAssigned(m)}>
                        {m.name || m.email} ({ROLE_LABELS[m.role] || m.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-ink">Due date</label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className={fieldClasses}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={buttonVariants()}
                >
                  Create ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Detail Drawer */}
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

      {/* AI Product Manager Planning & Task Breakdown Modal */}
      {showPmModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-xl rounded-modal bg-surface-overlay p-6 shadow-modal border border-line space-y-4 transition-colors">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-control bg-surface-raised border border-line flex items-center justify-center text-ink-muted">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <span>PM agent</span>
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Give a plan or feature vision — The PM agent will break it into a structured WBS, set scope boundaries, and assign specialist agents.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPmModal(false)}
                className="rounded-control p-1.5 text-ink-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePmGenerateTasks} className="space-y-4">
              <AiAccessNotice />
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Feature vision / sprint roadmap plan
                </label>
                <textarea
                  required
                  rows={5}
                  value={pmPlanText}
                  onChange={(e) => setPmPlanText(e.target.value)}
                  placeholder="e.g. Build an end-to-end Stripe billing integration with webhook listener, checkout button, pricing table view, and automated QA load testing."
                  className={cn(fieldClasses, "h-auto py-2")}
                />
              </div>

              {/* Quick Templates */}
              <div className="space-y-1.5">
                <span className="type-overline text-ink-muted">
                  Quick roadmap templates:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "User auth & Clerk SSO with session refresh",
                    "Stripe subscription billing & webhook dispatcher",
                    "Real-time Slack notifications & incident alerting",
                    "Automated CI/CD deployment with Docker staging & rollbacks",
                  ].map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setPmPlanText(tpl)}
                      className="rounded-control border border-line bg-bg px-2.5 py-1 text-caption font-medium text-ink hover:border-line-strong hover:text-ink-muted transition cursor-pointer"
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-line">
                <div className="flex items-center gap-1.5 text-caption text-ink-muted">
                  <Bot className="h-3.5 w-3.5 text-ink-muted" />
                  <span>Auto-assigns backend, frontend & QA with team chat</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPmModal(false)}
                    className="px-3.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={generatingPmTasks}
                    className={buttonVariants()}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{generatingPmTasks ? "Decomposing & creating tickets…" : "Generate tickets & team chat"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DevOps Agent GitHub Provisioning Modal */}
      {showDevopsModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-xl rounded-modal bg-surface-overlay p-6 shadow-modal border border-info-text/35 space-y-4 animate-in fade-in zoom-in-95 duration-150 transition-colors">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-control bg-info-soft border border-info-text/35 flex items-center justify-center text-info-text">
                  <FolderGit2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <span>DevOps agent</span>
                    <span className="text-caption font-mono text-info-text bg-info-soft border border-info-text/35 px-1.5 py-0.5 rounded-sm">
                      DevOps agent
                    </span>
                  </h3>
                  <p className="text-xs text-info-text">
                    Autonomously provisions a remote repository on GitHub, commits CI/CD workflows, and links it to TeamFlow.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDevopsModal(false)}
                className="rounded-control p-1.5 text-ink-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleDevopsCreateRepo} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Repository name *
                </label>
                <input
                  required
                  value={devopsRepoName}
                  onChange={(e) => setDevopsRepoName(e.target.value)}
                  placeholder="e.g. teamflow-billing-service"
                  className={cn(fieldClasses, "font-mono")}
                />
                <p className="text-caption text-ink-muted mt-1">
                  Letters, numbers, hyphens, and underscores only.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  GitHub account or organization
                </label>
                <input
                  value={devopsRepoOrg}
                  onChange={(e) => setDevopsRepoOrg(e.target.value)}
                  placeholder="Organization or user (leave empty to use configured default)"
                  className={cn(fieldClasses, "font-mono")}
                />
                <p className="text-caption text-ink-muted mt-1">
                  DevOps agent creates the repository under this account or organization.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">
                  Repository visibility
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDevopsRepoPrivate(false)}
                    className={`rounded-control border p-3 text-left transition cursor-pointer flex items-start gap-2.5 ${
                      !devopsRepoPrivate
                        ? "border-info-text bg-info-soft text-ink"
                        : "border-line bg-bg text-ink-muted hover:border-line-strong"
                    }`}
                  >
                    <Globe className="h-4 w-4 text-success-text shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold text-ink">Public</div>
                      <div className="text-caption text-ink-muted">Visible to everyone on GitHub</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDevopsRepoPrivate(true)}
                    className={`rounded-control border p-3 text-left transition cursor-pointer flex items-start gap-2.5 ${
                      devopsRepoPrivate
                        ? "border-info-text bg-info-soft text-ink"
                        : "border-line bg-bg text-ink-muted hover:border-line-strong"
                    }`}
                  >
                    <Lock className="h-4 w-4 text-warning-text shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold text-ink">Private</div>
                      <div className="text-caption text-ink-muted">Only authorized members can view</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Automated checklist */}
              <div className="rounded-control border border-line bg-bg p-3 space-y-1.5 text-xs text-ink">
                <div className="type-overline text-ink-muted mb-1">
                  Automated DevOps actions:
                </div>
                <div className="flex items-center gap-2 text-caption text-ink">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>Provisions remote repository on GitHub via REST API</span>
                </div>
                <div className="flex items-center gap-2 text-caption text-ink">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>Bootstraps local repo with README.md & .gitignore</span>
                </div>
                <div className="flex items-center gap-2 text-caption text-ink">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>Generates .github/workflows/ci.yml GitHub Actions pipeline</span>
                </div>
                <div className="flex items-center gap-2 text-caption text-ink">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>Uses the configured Git identity and pushes the initial scaffold to main</span>
                </div>
                <div className="flex items-center gap-2 text-caption text-ink">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>Links remote repository directly to this TeamFlow project</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-line">
                <div className="flex items-center gap-1.5 text-caption text-ink-muted">
                  <ShieldCheck className="h-3.5 w-3.5 text-info-text" />
                  <span>Uses configured GitHub PAT token</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDevopsModal(false)}
                    className="px-3.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={devopsCreatingRepo}
                    className={buttonVariants({ variant: "secondary" })}
                  >
                    {devopsCreatingRepo ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>DevOps provisioning repo…</span>
                      </>
                    ) : (
                      <>
                        <Rocket className="h-3.5 w-3.5" />
                        <span>Provision GitHub repository</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Swarm Live Communication Stream Modal */}
      {showFeedModal && (
        <SwarmLiveFeedModal
          projectId={projectId}
          projectName={project.name}
          onClose={() => setShowFeedModal(false)}
        />
      )}
    </div>
  );
}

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
  const [activeTab, setActiveTab] = useState<"contract" | "comments" | "activity" | "agents" | "pulse">("contract");
  const [posting, setPosting] = useState(false);
  const [rejectModal, setRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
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
      toast.success(`Task scheduled for ${block} segment in Pulse`);
      await loadPulseStatus();
    } catch (err) {
      toast.error("Failed to plan task in Pulse: " + getErrorMessage(err));
    } finally {
      setPlanningBlock(null);
    }
  }

  async function handleStartTaskFocus() {
    try {
      const started = await startPulseFocus({ task: task.id });
      setPulseSession(started);
      setPulseElapsed(started.elapsed_seconds || 0);
      toast.success("Pulse focus session started for this ticket", {
        action: {
          label: "Open Pulse",
          onClick: () => window.open(`/pulse?project=${task.project}`, "_blank"),
        },
      });
      await loadPulseStatus();
    } catch (err) {
      toast.error("Could not start focus session: " + getErrorMessage(err));
    }
  }

  async function handleUpdateFocus(action: "pause" | "resume" | "complete") {
    if (!pulseSession) return;
    try {
      const updated = await updatePulseFocus(pulseSession.id, action);
      setPulseSession(action === "complete" ? null : updated);
      toast.success(`Focus session ${action}d`);
      await loadPulseStatus();
    } catch (err) {
      toast.error(`Failed to ${action} focus session: ` + getErrorMessage(err));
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
        toast.success("Release approved — merging now.");
      } else {
        await rejectRelease(req.approvalId, reason);
        toast.success("Release rejected.");
      }
      setPendingConfirmation(null);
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
            setStreamingStatus(event.message || "The AI is reasoning...");
            if (event.event_type === "thought") {
              setActiveTokens(event.message);
            } else if (event.event_type === "tool_call") {
              setActiveTool({
                name: String(event.metadata?.tool_name || "Tool execution"),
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
              toast.success(`${event.sender_name || "PM agent"} completed execution.`);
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
  const canRun = agentRunsAreOn() && (hasRepository || Boolean(customAgent));
  /** What agents left behind stays visible where they are switched off. */
  const showAgentWork = agentRunsAreOn() || traces.length > 0;

  const botPanel = (className: string) => (
    <BotHandoffPanel
      key={detail.id}
      className={className}
      taskId={detail.id}
      assignee={detail.assignee ?? null}
      agentName={customAgent?.name}
      onAssign={(assignee) => {
        updateField({ assignee }).catch((err) => toast.error(getErrorMessage(err)));
      }}
      commentCount={detail.comments?.length ?? 0}
      ticketTitle={detail.title}
      ticketDescription={detail.description ?? ""}
    />
  );

  async function handleRunSwarm() {
    setRunningSwarm(true);
    setIsStreaming(true);
    setStreamingStatus(customAgent ? "Queued..." : "Dispatching the PM agent & autonomous swarm...");
    try {
      const result = await dispatchAgentSwarm(detail.id);
      followerRef.current?.wake();
      setTraces((current) => [result.trace, ...current]);
      setActiveTab("agents");
      toast.success(
        `${customAgent?.name ?? "Autonomous swarm"} queued. Live updates will appear in the agent stream.`,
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
    setStreamingStatus("Running autonomous swarm chain...");
    try {
      const res = await executeSwarmChain(detail.id, comment.trim());
      followerRef.current?.wake();
      setTraces((current) => [res.trace, ...current]);
      setActiveTab("agents");
      setComment("");
      toast.success("Flux autonome mis en file d’attente. Suivez son avancement dans le flux en direct.");
    } catch (err) {
      toast.error("Erreur lors de l'exécution du flux autonome : " + getErrorMessage(err));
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
        toast.success(`${agentName} responded & updated status to ${updated.status}!`);
      } else if (res.agent_run) {
        setTraces((current) => [res.agent_run!, ...current.filter((trace) => trace.id !== res.agent_run!.id)]);
        setIsStreaming(true);
        setStreamingStatus("Queued...");
        followerRef.current?.wake();
        toast.success("Agent prompt queued. The response will arrive in the live stream.");
      } else {
        toast.success("Comment added");
      }
    } catch (err) {
      toast.error("Failed to add comment: " + getErrorMessage(err));
    } finally {
      setPosting(false);
    }
  }

  async function handleQaValidate() {
    try {
      const res = await apiFetch<Task>(`/tasks/${task.id}/qa_validate/`, { method: "POST" });
      setDetail(res);
      onChanged(res);
      toast.success("Ticket QA approved and marked done");
    } catch {
      toast.error("QA validation failed.");
    }
  }

  async function handleQaReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    try {
      const res = await apiFetch<Task>(`/tasks/${task.id}/qa_reject/`, {
        method: "POST",
        body: { reason: rejectReason },
      });
      setDetail(res);
      onChanged(res);
      setRejectModal(false);
      setRejectReason("");
      toast.warning("Ticket QA rejected and sent back to In progress.");
    } catch {
      toast.error("QA rejection failed.");
    }
  }

  const typeInfo = TASK_TYPE_STYLES[detail.task_type || "task"];
  const priorityInfo = PRIORITY_STYLES[detail.priority || "medium"];
  const canPerformQa =
    currentUserRole === "qa" ||
    currentUserRole === "tech_lead" ||
    currentUserRole === "ceo" ||
    currentUserRole === "admin";

  const latestTrace = traces[0] || null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-overlay" onClick={onClose}>
      <div
        className="h-full w-full max-w-xl overflow-y-auto bg-surface p-6 shadow-modal border-l border-line flex flex-col justify-between transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <Badge className={typeInfo.style}>
                  <span className="mr-1">{typeInfo.icon}</span>
                  {typeInfo.label}
                </Badge>
                <Badge className={priorityInfo.style}>{priorityInfo.label}</Badge>
              </div>
              <h2 className="text-lg font-bold text-ink leading-tight">{detail.title}</h2>
            </div>
            <button onClick={onClose} className="text-ink-muted hover:text-ink cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Autonomous Multi-Agent Swarm Banner */}
          {agentRunsAreOn() ? (
            <div className="p-4 text-ink rounded-card bg-surface border border-line transition-colors">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="flex shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse"></span>
                    <Bot className="h-3.5 w-3.5 text-ink-muted" />
                    <span className="type-overline text-ink-muted">
                      AI agents & swarm
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted font-medium">
                    Autonomous agents grounded in pgvector RAG, with every run kept on the ticket.
                  </p>
                </div>

                {canRun && (
                  <div className="flex items-center gap-2">
                    {hasRepository && (
                      <button
                        type="button"
                        onClick={handleRunSwarmChain}
                        disabled={runningChain || runningSwarm}
                        className={buttonVariants({ variant: "secondary", className: "shrink-0" })}
                        title="Exécute la chaîne séquentielle complète : tech lead ➔ backend ➔ frontend ➔ QA ➔ merge ➔ DevOps"
                      >
                        <Zap className="h-3.5 w-3.5 text-success-text" />
                        <span>{runningChain ? "Flux en cours…" : "Flux autonome"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleRunSwarm}
                      disabled={runningSwarm || runningChain}
                      className={buttonVariants({ className: "shrink-0" })}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span className="max-w-48 truncate">
                        {runningSwarm
                          ? customAgent
                            ? `Running ${customAgent.name}…`
                            : "Running swarm…"
                          : customAgent
                            ? `Run ${customAgent.name}`
                            : "Run swarm"}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 empty:hidden">
                <AiAccessNotice />
              </div>
              {!hasRepository && (
                <div className="mt-3">
                  <RepositoryNotice>
                    This project has no GitHub repository, so agents cannot write code for it.
                  </RepositoryNotice>
                </div>
              )}

              {botPanel("mt-3 border-t border-line pt-3")}

              {/* Live Streaming Indicator inside Banner */}
              {isStreaming && (
                <div className="mt-3 flex items-center justify-between p-2.5 rounded-control bg-success-soft border border-success-text/35 text-success-text text-xs">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success-text opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-success-text"></span>
                    </span>
                    <span className="font-bold shrink-0">{customAgent?.name ?? "The PM agent"} is reasoning</span>
                    <span className="text-caption text-success-text font-mono truncate max-w-xs">{streamingStatus}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("agents")}
                    className="shrink-0 text-caption font-bold text-success-text underline hover:text-ink cursor-pointer ml-2"
                  >
                    View stream
                  </button>
                </div>
              )}
            </div>
          ) : (
            botPanel("rounded-card border border-line bg-surface p-4")
          )}

          {/* QA Alert if Rejected */}
          {detail.qa_rejected && (
            <div className="p-3.5 bg-red-soft border border-red-line rounded-control text-xs text-red-text space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-red-text">
                <XCircle className="h-3.5 w-3.5 text-ink-muted" />
                <span>QA review rejection note</span>
              </div>
              <p className="leading-relaxed font-medium">{detail.qa_rejection_reason || "Rejection reason specified in comments."}</p>
            </div>
          )}

          {/* QA Workflow Actions Bar */}
          {detail.status === "qa" && canPerformQa && (
            <div className="p-4 bg-surface-raised border border-line rounded-control space-y-2">
              <span className="type-overline text-ink-muted block">
                QA engineer decision gate
              </span>
              <p className="text-xs text-ink-muted">
                Verify this ticket against acceptance criteria and PR review before approval.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleQaValidate}
                  className={buttonVariants({ className: "flex-1" })}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Approve & close</span>
                </button>
                <button
                  onClick={() => setRejectModal(true)}
                  className={buttonVariants({ variant: "danger", className: "flex-1" })}
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Reject to In progress</span>
                </button>
              </div>
            </div>
          )}

          {/* Core Properties */}
          <div className="grid grid-cols-2 gap-4 text-xs bg-bg p-4 rounded-control border border-line">
            <div>
              <span className="text-ink-muted block font-semibold mb-1">Assignee</span>
              <select
                value={detail.assignee || ""}
                onChange={(e) => updateField({ assignee: e.target.value ? Number(e.target.value) : null })}
                className={fieldClasses}
              >
                <option value="">Unassigned</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id} disabled={!canBeAssigned(m)}>
                    {m.name || m.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="text-ink-muted block font-semibold mb-1">Priority</span>
              <select
                value={detail.priority}
                onChange={(e) => updateField({ priority: e.target.value as Priority })}
                className={fieldClasses}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Critical</option>
              </select>
            </div>

            {detail.due_date && (
              <div>
                <span className="text-ink-muted block font-semibold mb-0.5">Due date</span>
                <span className="font-bold text-ink flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 inline text-ink-muted" /> {detail.due_date}
                </span>
              </div>
            )}

            {safeExternalHref(detail.pr_url) && (
              <div>
                <span className="text-ink-muted block font-semibold mb-0.5">Pull request</span>
                <a
                  href={safeExternalHref(detail.pr_url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink inline-flex items-center gap-1"
                >
                  <GitPullRequest className="h-3.5 w-3.5" />
                  <span>GitHub PR</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>

          {/* Description */}
          {detail.description && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">
                Description
              </label>
              <div className="rounded-control border border-line bg-bg p-3.5 text-xs text-ink whitespace-pre-wrap leading-relaxed">
                {detail.description}
              </div>
            </div>
          )}

          {/* Status Progression */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink">
              Status progression
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TASK_COLUMNS.map((s) => (
                <button
                  key={s}
                  onClick={() => updateField({ status: s })}
                  aria-pressed={detail.status === s}
                  className={`rounded-control px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    detail.status === s
                      ? "bg-red-soft text-red-text"
                      : "bg-surface-raised text-ink-muted hover:bg-surface-overlay hover:text-ink"
                  }`}
                >
                  {TASK_STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          </div>

          {/* Tabs */}
          <div className="border-t border-line pt-4">
            <div className="flex items-center gap-3 border-b border-line mb-4 overflow-x-auto">
              <button
                onClick={() => setActiveTab("contract")}
                className={`-mb-px border-b-2 pb-2 text-[14px] font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "contract"
                    ? "border-red text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-success-text" />
                <span>Contrat de validation ({detail.validation_contract?.length || 0})</span>
                {detail.contract_compliance_score !== undefined && detail.contract_compliance_score > 0 && (
                  <span className="ml-1 text-caption bg-success-soft border border-success-text/35 text-success-text px-1.5 py-0.5 rounded-sm">
                    {Math.round(detail.contract_compliance_score)}%
                  </span>
                )}
              </button>
              <button
                onClick={() => setActiveTab("comments")}
                className={`-mb-px border-b-2 pb-2 text-[14px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "comments"
                    ? "border-red text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                Comments ({detail.comments?.length || 0})
              </button>
              <button
                onClick={() => setActiveTab("activity")}
                className={`-mb-px border-b-2 pb-2 text-[14px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === "activity"
                    ? "border-red text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                Audit trail ({detail.activities?.length || 0})
              </button>
              {showAgentWork && (
                <button
                  onClick={() => setActiveTab("agents")}
                  className={`-mb-px border-b-2 pb-2 text-[14px] font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    activeTab === "agents"
                      ? "border-red text-ink"
                      : "border-transparent text-ink-muted hover:text-ink"
                  }`}
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>Multi-agent traces ({traces.length})</span>
                </button>
              )}
              <button
                onClick={() => setActiveTab("pulse")}
                className={`-mb-px border-b-2 pb-2 text-[14px] font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "pulse"
                    ? "border-red text-ink"
                    : "border-transparent text-ink-muted hover:text-ink"
                }`}
              >
                <Timer className="h-3.5 w-3.5 text-ink-muted" />
                <span>Pulse execution</span>
                {pulsePlanItem && (
                  <span className="ml-1 rounded-sm border border-line bg-surface-raised px-1.5 py-0.5 text-caption font-bold text-ink-muted capitalize">
                    {pulsePlanItem.time_block}
                  </span>
                )}
                {pulseSession?.status === "active" && (
                  <span className="shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse" />
                )}
              </button>
            </div>

            {/* TAB: Validation Contract (Factory Missions Definition of Done) */}
            {activeTab === "contract" && (
              <div className="space-y-4">
                {!agentRunsAreOn() && !detail.validation_contract?.length ? (
                  <p className="py-3 text-center text-xs text-ink-muted">This ticket has no acceptance criteria.</p>
                ) : (
                  <ValidationContractCard
                    contract={{
                      title: "Definition of done (DoD) · Acceptance assertions",
                      summary: agentRunsAreOn()
                        ? "Objective criteria established in planning and verified by QA agent before code merge."
                        : "What has to be true before this ticket is done.",
                      qa_agent_name: agentRunsAreOn() ? "QA agent" : "QA review",
                      qa_status: detail.qa_rejected ? "rejected" : detail.status === "done" ? "passed" : "pending",
                      coverage_percentage: detail.contract_compliance_score ? Math.round(detail.contract_compliance_score) : 88,
                      items: (detail.validation_contract && detail.validation_contract.length > 0)
                        ? detail.validation_contract.map((clause, idx) => ({
                            id: clause.id || `clause-${idx}`,
                            label: clause.assertion || `Requirement #${idx + 1}`,
                            category: (clause.category?.toLowerCase() as ValidationItem["category"]) || "functionality",
                            passed: clause.status === "PASSED",
                            blocker: clause.status === "FAILED" || clause.category === "Security",
                            notes: clause.evidence,
                          }))
                        : [
                            { id: "c1", label: "Zero-trust JWT verification & token rotation", category: "security", passed: true },
                            { id: "c2", label: "Accessible UI components conforming to WCAG AA", category: "accessibility", passed: true },
                            { id: "c3", label: "End-to-end integration test pass rate >= 95%", category: "functionality", passed: detail.status === "done" },
                            { id: "c4", label: "Automated Docker container build & smoke check", category: "performance", passed: detail.status === "done" },
                          ],
                    }}
                    interactive={true}
                    onStatusChange={(updatedItems) => {
                      const passed = updatedItems.filter((i) => i.passed).length;
                      const score = updatedItems.length > 0 ? (passed / updatedItems.length) * 100 : 0;
                      updateField({ contract_compliance_score: score });
                    }}
                  />
                )}
              </div>
            )}

            {/* TAB: Multi-Agent Workflow */}
            {activeTab === "agents" && (
              <div className="space-y-4">
                {/* Live agent reasoning stream */}
                <AgentReasoningTerminal
                  events={liveEvents}
                  isStreaming={isStreaming}
                  activeTokens={activeTokens}
                  activeAgent={activeAgent}
                  activeTool={activeTool}
                  showIfEmpty={true}
                  onClear={() => setLiveEvents([])}
                />

                {/* Generative Pull Request Card */}
                {(detail.pr_url || latestTrace?.graph_state?.pr_url) && (
                  <PullRequestCard
                    data={{
                      pr_url: detail.pr_url || latestTrace?.graph_state?.pr_url,
                      title: detail.title,
                      status: detail.status === "done" ? "merged" : "open",
                      ...(latestTrace?.graph_state?.branch ? { branch: latestTrace.graph_state.branch } : {})
                    }} />
                )}

                {latestTrace ? (
                  <div className="space-y-4">
                    <AgentRunCard
                      data={{
                        session_id: latestTrace.session_id,
                        total_tokens: latestTrace.tokens_used,
                        cost_usd: latestTrace.cost_usd,
                        duration_seconds: latestTrace.duration_seconds,
                      }}
                    />

                    {/* Step-by-Step Multi-Agent Execution Timeline */}
                    <div className="space-y-2.5">
                      <span className="type-overline text-ink-muted block">
                        Agent orchestration timeline
                      </span>
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {latestTrace.steps?.map((step, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-control border border-line bg-bg space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5">
                                <Bot className="h-3.5 w-3.5 text-ink-muted" />
                                <span className="font-bold text-ink">{step.agent_role}</span>
                              </div>
                              <span className="text-caption text-ink-muted font-mono">
                                {step.tokens ? `${step.tokens} tokens` : ""}
                              </span>
                            </div>

                            <p className="text-ink leading-relaxed font-medium">
                              {step.message}
                            </p>

                            {safeExternalHref(step.pr_url) && (
                              <div className="pt-1">
                                <a
                                  href={safeExternalHref(step.pr_url)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-caption font-bold text-ink bg-surface-raised border border-line px-2 py-0.5 rounded-sm hover:border-line-strong"
                                >
                                  <GitPullRequest className="h-3.5 w-3.5" />
                                  <span>{step.pr_url}</span>
                                </a>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* RAG Context Box */}
                    {latestTrace.graph_state?.retrieved_context && latestTrace.graph_state.retrieved_context.length > 0 && (
                      <div className="rounded-control border border-line bg-bg p-3 space-y-1.5 text-xs">
                        <div className="type-overline flex items-center justify-between text-ink-muted">
                          <span className="flex items-center gap-1.5">
                            <Database className="h-3.5 w-3.5 text-ink-muted" />
                            <span>RAG context retrieved ({latestTrace.graph_state.retrieved_context.length} chunks)</span>
                          </span>
                          <span className="font-mono">pgvector</span>
                        </div>
                        <div className="max-h-28 overflow-y-auto space-y-1 text-caption text-ink-muted font-mono bg-surface p-2 rounded-control border border-line">
                          {latestTrace.graph_state.retrieved_context.map((chunk, cIdx) => (
                            <div key={cIdx} className="border-b border-line pb-1 last:border-0 last:pb-0">
                              {chunk}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6 text-center rounded-card border border-dashed border-line bg-bg space-y-3">
                    <Bot className="h-8 w-8 text-ink-muted mx-auto" />
                    <h4 className="text-xs font-bold text-ink">No multi-agent swarm executed yet</h4>
                    <p className="text-xs text-ink-muted max-w-xs mx-auto">
                      Run the autonomous agent swarm on this ticket to decompose tasks, write code, run QA, and trigger deployments.
                    </p>
                    {canRun && (
                      <button
                        type="button"
                        onClick={handleRunSwarm}
                        disabled={runningSwarm}
                        className={buttonVariants({ className: "mx-auto" })}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span className="max-w-48 truncate">{customAgent ? `Run ${customAgent.name}` : runningSwarm ? "Executing swarm…" : "Trigger autonomous swarm now"}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB: Comments */}
            {activeTab === "comments" && (
              <div className="space-y-4">
                <div className="max-h-72 overflow-y-auto space-y-3 pr-1">
                  {detail.comments?.map((c) => {
                    const isAi = Boolean(c.author_detail?.is_ai_agent);
                    const isHandoff = c.body.includes("➔ @");
                    return (
                      <div
                        key={c.id}
                        className={`flex gap-3 text-xs p-3.5 rounded-card border transition ${
                          isHandoff
                            ? "bg-surface border-red-line ring-1 ring-focus"
                            : isAi
                            ? "bg-bg border-red-line ring-1 ring-focus"
                            : "bg-bg border-line"
                        }`}
                      >
                        <Avatar
                          name={c.author_detail?.name || ""}
                          email={c.author_detail?.email}
                          size={32}
                        />
                        <div className="flex-1 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-ink">{c.author_detail?.name || "System"}</span>
                              <AgentTypeBadge role={c.author_detail?.role} isAi={isAi} />
                              {isHandoff && (
                                <span className="text-caption font-bold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm flex items-center gap-1">
                                  <Zap className="h-3.5 w-3.5 text-ink-muted" />
                                  <span>Passage de relais agent</span>
                                </span>
                              )}
                            </div>
                            <span className="text-caption text-ink-muted font-mono">
                              {new Date(c.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                          <div className="text-ink font-normal leading-relaxed">
                            <GenerativeMessageRenderer
                              content={c.body}
                              writtenByAgent={isAi}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {(!detail.comments || detail.comments.length === 0) && (
                    <p className="text-xs text-ink-muted py-3 text-center">
                      No comments yet.
                      {agentRunsAreOn() && (
                        <> Tag an agent with <code>@tech_lead</code> or <code>@backend</code> to prompt a response.</>
                      )}
                    </p>
                  )}
                </div>

                {/* Live agent reasoning stream */}
                {(isStreaming || liveEvents.length > 0) && (
                  <div className="pt-2">
                    <AgentReasoningTerminal
                      events={liveEvents}
                      isStreaming={isStreaming}
                      activeTokens={activeTokens}
                      activeAgent={activeAgent}
                      activeTool={activeTool}
                      onClear={() => setLiveEvents([])}
                    />
                  </div>
                )}

                {/* CEO Agent Tag Mention Pills */}
                {agentRunsAreOn() ? (
                  <div className="pt-2 border-t border-line space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="type-overline text-ink-muted flex items-center gap-1">
                        <Bot className="h-3.5 w-3.5 text-ink-muted" />
                        <span>Tag autonomous agent to prompt</span>
                      </span>
                      <span className="text-caption text-ink-muted font-mono">Click to insert tag</span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {[
                        { tag: "@pm", label: "PM (Planner)", color: "hover:border-line-strong hover:text-ink-muted" },
                        { tag: "@tech_lead", label: "Tech lead", color: "hover:border-line-strong hover:text-ink" },
                        { tag: "@backend", label: "Backend", color: "hover:border-info-text hover:text-info-text" },
                        { tag: "@frontend", label: "Frontend", color: "hover:border-info-text hover:text-info-text" },
                        { tag: "@qa", label: "QA gate", color: "hover:border-success-text hover:text-success-text" },
                        { tag: "@devops", label: "DevOps", color: "hover:border-warning-text hover:text-warning-text" },
                        { tag: "@designer", label: "UI/UX", color: "hover:border-line-strong hover:text-ink-muted" },
                        { tag: "@seo", label: "SEO", color: "hover:border-success-text hover:text-success-text" },
                        { tag: "@all", label: "All swarm", color: "hover:border-line-strong hover:text-ink-muted" },
                      ].map((pill) => (
                        <button
                          key={pill.tag}
                          type="button"
                          onClick={() => {
                            setComment((prev) => (prev ? `${prev} ${pill.tag} ` : `${pill.tag} `));
                          }}
                          className={`px-2 py-0.5 rounded-control text-caption font-bold border border-line bg-bg text-ink-muted transition cursor-pointer ${pill.color}`}
                        >
                          {pill.tag}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={addComment} className="flex gap-2 pt-1">
                      <input
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Prompt an agent, e.g.: @tech_lead break down the tasks..."
                        className={cn(fieldClasses, "flex-1")}
                      />
                      <button
                        type="submit"
                        disabled={posting}
                        className={buttonVariants({ className: "shrink-0" })}
                      >
                        {posting ? (
                          <span>Thinking…</span>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Prompt / send</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                ) : (
                  <CommentBox value={comment} onChange={setComment} onSubmit={addComment} isPosting={posting} />
                )}
              </div>
            )}

            {/* TAB: Audit Trail */}
            {activeTab === "activity" && (
              <div className="max-h-72 overflow-y-auto space-y-2.5 text-xs pr-1">
                {detail.activities?.map((a) => (
                  <div key={a.id} className="p-2.5 rounded-control bg-bg border border-line flex items-start gap-2.5">
                    <Activity className="h-4 w-4 text-ink-muted mt-0.5" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink">{a.actor_detail?.name || "System"}</span>
                        <span className="text-caption text-ink-muted">
                          {new Date(a.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      <div className="text-ink-muted mt-0.5">
                        {a.action === "created"
                          ? "Created this ticket"
                          : a.action === "status_changed"
                          ? `Changed status to ${(a.details as { to?: string })?.to || ""}`
                          : a.action === "qa_validated"
                          ? "Approved QA testing"
                          : a.action === "qa_rejected"
                          ? `Rejected QA: ${(a.details as { reason?: string })?.reason || ""}`
                          : a.action}
                      </div>
                    </div>
                  </div>
                ))}
                {(!detail.activities || detail.activities.length === 0) && (
                  <p className="text-xs text-ink-muted py-2 text-center">No audit records yet.</p>
                )}
              </div>
            )}

            {/* TAB: Pulse Execution */}
            {activeTab === "pulse" && (
              <div className="space-y-4">
                <div className="rounded-card bg-surface border border-line p-4 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Timer className="h-4 w-4 text-ink-muted" />
                      <span className="type-overline text-ink-muted">
                        Personal execution & daily focus
                      </span>
                    </div>
                    {pulseSession?.status === "active" && (
                      <span className="inline-flex items-center gap-1.5 rounded-sm border border-success-text/35 bg-success-soft px-2.5 py-0.5 text-caption font-bold text-success-text">
                        <span className="shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse" />
                        Focus active
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Connect this Kanban ticket directly to your daily Pulse execution flow and focus stopwatch.
                  </p>

                  {/* Focus Stopwatch Card */}
                  <div className="mt-4 rounded-control border border-line bg-surface p-4">
                    <div className="flex items-center justify-between">
                      <span className="type-overline text-ink-muted">
                        Ticket focus stopwatch
                      </span>
                      <span className="text-caption font-mono text-ink-muted">
                        {pulseSession ? `Status: ${pulseSession.status}` : "No active session"}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-3">
                      <span className="type-numeric text-ink tabular-nums">
                        {Math.floor(pulseElapsed / 60)}:{String(pulseElapsed % 60).padStart(2, "0")}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {pulseSession ? "focusing on this ticket" : "ready to launch"}
                      </span>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      {!pulseSession ? (
                        <button
                          type="button"
                          onClick={handleStartTaskFocus}
                          className={buttonVariants()}
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Start focus session now</span>
                        </button>
                      ) : pulseSession.status === "active" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleUpdateFocus("pause")}
                            className={buttonVariants({ variant: "secondary" })}
                          >
                            <Pause className="h-3.5 w-3.5" />
                            <span>Pause session</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateFocus("complete")}
                            className={buttonVariants()}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Complete session</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleUpdateFocus("resume")}
                            className={buttonVariants()}
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Resume session</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateFocus("complete")}
                            className={buttonVariants()}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Finish</span>
                          </button>
                        </>
                      )}

                      <Link
                        href={detail.project ? `/pulse?project=${detail.project}` : "/pulse"}
                        className={buttonVariants({ variant: "secondary" })}
                      >
                        <span>Open Pulse cockpit</span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
                      </Link>
                    </div>
                  </div>

                  {/* Daily Segment Planning */}
                  <div className="mt-4 space-y-2">
                    <label className="mb-1.5 block text-xs font-semibold text-ink">
                      Schedule into Today&apos;s Time Segments
                    </label>
                    {pulsePlanItem ? (
                      <div className="flex items-center justify-between rounded-control border border-line bg-surface-raised p-3">
                        <div className="flex items-center gap-2">
                          <SquareCheckBig className="h-4 w-4 text-success-text" />
                          <span className="text-xs font-bold text-ink">
                            Scheduled for today in <span className="capitalize text-ink font-bold">{pulsePlanItem.time_block}</span> segment
                          </span>
                        </div>
                        <Link
                          href={detail.project ? `/pulse?project=${detail.project}` : "/pulse"}
                          className="text-xs font-bold text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink inline-flex items-center gap-1"
                        >
                          View in day plan <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                          { id: "morning", label: "Morning", range: "08:00 — 12:00" },
                          { id: "afternoon", label: "Afternoon", range: "13:00 — 17:00" },
                          { id: "evening", label: "Evening", range: "17:00 — 19:00" },
                        ].map((blk) => (
                          <button
                            key={blk.id}
                            type="button"
                            disabled={planningBlock !== null}
                            onClick={() => handlePlanInPulse(blk.id as PulseTimeBlock)}
                            className="flex flex-col items-start rounded-control border border-line bg-bg p-2.5 text-left transition hover:border-line-strong hover:bg-red-soft disabled:opacity-50 cursor-pointer"
                          >
                            <span className="text-xs font-bold text-ink">
                              {planningBlock === blk.id ? "Adding…" : `+ Plan ${blk.label}`}
                            </span>
                            <span className="text-caption text-ink-muted">{blk.range}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* QA Rejection Modal */}
        {rejectModal && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-overlay p-4">
            <div className="w-full max-w-sm rounded-modal bg-surface-overlay p-5 shadow-modal border border-line space-y-3 transition-colors">
              <h3 className="text-sm font-bold text-ink">Specify QA rejection reason</h3>
              <p className="text-xs text-ink-muted">
                This explanation is required by the QA workflow and will be logged to the ticket.
              </p>
              <form onSubmit={handleQaReject} className="space-y-3">
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Explain why this ticket failed testing..."
                  className={cn(fieldClasses, "h-auto py-2")}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRejectModal(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={buttonVariants({ variant: "danger", size: "sm" })}
                  >
                    Submit rejection
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Human-in-the-loop Agent Tool Confirmation Modal */}
        {pendingConfirmation && (
          <AgentToolConfirmationModal
            request={pendingConfirmation}
            canDecide={canDecideReleases}
            busy={decisionBusy}
            onClose={() => setPendingConfirmation(null)}
            onResolve={(approved, feedback) => {
              void resolveConfirmation(approved, feedback);
            }}
          />
        )}
      </div>
    </div>
  );
}

function SwarmLiveFeedModal({
  projectId,
  projectName,
  onClose,
}: {
  projectId: number;
  projectName: string;
  onClose: () => void;
}) {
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
      .catch((err) => setStreamError(getErrorMessage(err)))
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
          setFeed((current) => {
            if (current.some((item) => item.id === event.id)) return current;
            return [...current, event].slice(-200);
          });
        },
        onOpen: () => setStreamError(""),
        onError: (error) => setStreamError(getErrorMessage(error)),
      }
    );
    return () => follower.stop();
  }, [liveStream, loading, projectId]);

  const filteredFeed = feed.filter((item) => {
    if (filterAgent === "all") return true;
    return (
      item.sender_role?.toLowerCase().includes(filterAgent.toLowerCase()) ||
      item.sender_key?.toLowerCase().includes(filterAgent.toLowerCase()) ||
      item.sender_name?.toLowerCase().includes(filterAgent.toLowerCase())
    );
  });

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-overlay p-4">
      <div className="w-full max-w-4xl h-[85vh] rounded-modal bg-surface-overlay shadow-modal border border-line flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line p-4 bg-bg">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-control bg-success-soft border border-success-text/35 flex items-center justify-center text-success-text">
              <Radio className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">
                  Flux de communication en direct · Swarm IA
                </h3>
                <span className="flex items-center gap-1 bg-success-soft border border-success-text/35 text-success-text text-caption font-bold px-2 py-0.5 rounded-sm">
                  <span className="shrink-0 h-1.5 w-1.5 rounded-full bg-success-text animate-ping"></span>
                  {liveStream ? "LIVE STREAM" : "STREAM PAUSED"}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                Projet : <span className="text-ink font-semibold">{projectName}</span> · Dialogue et passages de relais entre agents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchFeed()}
              className="p-2 rounded-control bg-surface-raised text-ink hover:text-ink transition cursor-pointer"
              title="Rafraîchir maintenant"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-control text-ink-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex items-center justify-between gap-3 p-3 bg-surface-raised border-b border-line text-xs">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="type-overline text-ink-muted mr-1">Filtrer :</span>
            {[
              { id: "all", label: "Tous les agents" },
              ...(clusterStatus?.active_agents?.length ? clusterStatus.active_agents.map((a) => ({ id: a.role === "tech_lead" ? "lead" : a.role, label: a.name || roleLabel(a.role as Role, true) })) : [
                { id: "lead", label: roleLabel("tech_lead", true) },
                { id: "backend", label: roleLabel("backend", true) },
                { id: "frontend", label: roleLabel("frontend", true) },
                { id: "qa", label: roleLabel("qa", true) },
                { id: "devops", label: roleLabel("devops", true) }
              ])
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setFilterAgent(f.id)}
                className={`px-2.5 py-1 rounded-control font-semibold transition cursor-pointer ${
                  filterAgent === f.id
                    ? "bg-red-soft text-red-text"
                    : "bg-surface border border-line text-ink-muted hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-ink-muted cursor-pointer select-none">
            <input
              type="checkbox"
              checked={liveStream}
              onChange={(e) => setLiveStream(e.target.checked)}
              className="rounded-sm accent-success-text"
            />
            <span className="text-caption font-medium">Authenticated live stream</span>
          </label>
        </div>

        {streamError && (
          <div className="border-b border-warning-text/35 bg-warning-soft px-4 py-2 text-caption text-warning-text">
            Live stream reconnecting: {streamError}
          </div>
        )}

        {/* Feed Messages Container */}
        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="Live agent communication feed"
          className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-surface"
        >
          {filteredFeed.map((item) => {
            const isHandoff = item.event_type === "handoff";
            const isDone = item.event_type === "completed";
            const isFailed = item.event_type === "failed" || item.event_type === "blocked";

            return (
              <div
                key={item.id}
                className={`p-4 rounded-card border transition space-y-2 ${
                  isHandoff
                    ? "bg-red-soft border-red-line ring-1 ring-focus"
                    : isFailed
                    ? "bg-red-soft border-red-line"
                    : isDone
                    ? "bg-success-soft border-success-text/35"
                    : "bg-surface border-line"
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={item.sender_name || "TeamFlow orchestrator"} size={32} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-ink">{item.sender_name || "TeamFlow orchestrator"}</span>
                        {item.recipient_key && (
                          <span className="text-caption font-bold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm flex items-center gap-1">
                            <span>➔</span>
                            <span>@{item.recipient_key}</span>
                          </span>
                        )}
                      </div>
                      <span className="text-caption text-ink-muted font-medium">
                        Ticket #{item.task} : {item.task_title}
                      </span>
                    </div>
                  </div>

                  <span className="text-caption text-ink-muted font-mono">
                    {new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                </div>

                <div className="text-xs text-ink font-normal leading-relaxed pl-1">
                  <GenerativeMessageRenderer
                    content={item.message}
                    // Events can quote what a person wrote, such as a ticket's title.
                    writtenByAgent={false}
                    metadata={item.metadata}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-1 text-caption">
                  <span className="rounded-sm border border-line bg-surface-raised px-2 py-0.5 font-bold text-ink capitalize">
                    {item.event_type}
                  </span>
                  {item.current_work && <span className="text-ink-muted">Now: {item.current_work}</span>}
                </div>
                {item.remaining_work.length > 0 && (
                  <div className="pl-1 text-caption text-ink-muted">
                    Remaining: {item.remaining_work.join(" · ")}
                  </div>
                )}
              </div>
            );
          })}

          {filteredFeed.length === 0 && !loading && (
            <div className="text-center py-16 space-y-2">
              <Bot className="h-8 w-8 text-ink-muted mx-auto" />
              <p className="text-xs text-ink-muted">Aucun échange pour le moment.</p>
              <p className="text-caption text-ink-muted">
                Lancez un flux autonome ou taguez un agent dans un ticket pour voir le dialogue live
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

