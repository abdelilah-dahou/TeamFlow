"use client";

import { valueLabel } from "@/lib/utils";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import DashboardLoading from "./loading";
import {
  useProjects,
  useTasks,
  useDeployments,
  useSeoAudits,
  useActivityFeed,
  useAgentClusterStatus,
} from "@/lib/queries";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { SwarmRunnerModal } from "@/components/SwarmRunnerModal";
import {
  Avatar,
  PRIORITY_STYLES,
  ROLE_COLORS,
  ROLE_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_STYLES,
} from "@/lib/ui";
import {
  FolderKanban,
  ListTodo,
  User,
  Rocket,
  Bot,
  Sparkles,
  ShieldCheck,
  Activity,
  ArrowRight,
  Crown,
  CheckCircle2,
  Code2,
  Calendar,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

const LANGFUSE_URL = process.env.NEXT_PUBLIC_LANGFUSE_URL;

export default function DashboardPage() {
  const { user } = useAuth();
  const { data: projects = [], isLoading: pLoading } = useProjects();
  const { data: tasks = [], isLoading: tLoading } = useTasks();
  const { data: deployments = [], isLoading: dLoading } = useDeployments();
  const { data: seoAudits = [] } = useSeoAudits();
  const { data: activityFeed = [] } = useActivityFeed();
  const { data: agentCluster = null } = useAgentClusterStatus();
  const [showSwarmModal, setShowSwarmModal] = useState(false);

  const loading = pLoading || tLoading || dLoading;

  const { openTickets, myTickets, inReviewTickets, qaTickets, latestDeploy, avgSeoScore } = useMemo(() => {
    return {
      openTickets: tasks.filter((t) => t.status !== "done"),
      myTickets: tasks.filter((t) => t.assignee === user?.id),
      inReviewTickets: tasks.filter((t) => t.status === "in_review"),
      qaTickets: tasks.filter((t) => t.status === "qa"),
      latestDeploy: deployments[0],
      avgSeoScore:
        seoAudits.length > 0
          ? Math.round(seoAudits.reduce((acc, a) => acc + (a.score || 0), 0) / seoAudits.length)
          : null,
    };
  }, [tasks, deployments, seoAudits, user?.id]);

  if (loading) {
    return <DashboardLoading />;
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Top Greeting Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6 transition-colors">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold text-ink">
              Welcome, {user?.name?.split(" ")[0] || "Team member"}
            </h1>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded-sm border ${ROLE_COLORS[user?.role || "member"]}`}
            >
              {ROLE_LABELS[user?.role || "member"]} view
            </span>
          </div>
          <p className="text-xs text-ink-muted mt-1">
            Real-time virtual workspace operations for <strong className="text-ink">{user?.organization_name || "Workspace"}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-control bg-surface-raised border border-line text-caption font-bold text-ink-muted">
            <Bot className="h-3.5 w-3.5 text-ink-muted" />
            <span>Google Antigravity SDK active</span>
          </div>
          {LANGFUSE_URL ? (
            <a
              href={LANGFUSE_URL}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary", className: "hidden md:inline-flex" })}
            >
              <Activity className="h-3.5 w-3.5 text-ink-muted" />
              <span>Langfuse observability</span>
            </a>
          ) : null}
          <Link
            href="/projects"
            className={buttonVariants()}
          >
            <span>Explore projects</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Role-Specific Action Center Banner */}
      {user?.role === "ceo" && (
        <div className="p-5 rounded-card bg-surface border border-line flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-colors">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-control bg-surface-raised border border-line text-ink-muted">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">Executive overview — CEO portal</h3>
              <p className="text-xs text-ink mt-1">
                All {projects.length} workspace projects active. Overall completion rate is{" "}
                <strong className="text-ink">
                  {tasks.length > 0 ? Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100) : 0}%
                </strong>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {avgSeoScore !== null && (
              <Badge className="bg-surface-raised text-ink-muted border-line font-semibold">
                SEO health: {avgSeoScore}/100
              </Badge>
            )}
            {latestDeploy && (
              <Badge className="bg-success-soft text-success-text border-success-text/35 font-semibold">
                Latest deploy: {valueLabel(latestDeploy.status)}
              </Badge>
            )}
          </div>
        </div>
      )}

      {user?.role === "tech_lead" && (
        <div className="p-5 rounded-card bg-surface border border-line flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-colors">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-control bg-surface-raised border border-line text-ink-muted">
              <Code2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">Tech lead action center</h3>
              <p className="text-xs text-ink mt-1">
                <strong className="text-ink">{inReviewTickets.length} tickets</strong> waiting for code review.{" "}
                <strong className="text-ink">{qaTickets.length} tickets</strong> ready for QA sign-off before release.
              </p>
            </div>
          </div>
          <Link
            href="/projects"
            className={buttonVariants()}
          >
            <span>Review code & PRs</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {user?.role === "qa" && (
        <div className="p-5 rounded-card bg-surface border border-success-text/35 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-colors">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-control bg-success-soft border border-success-text/35 text-success-text">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">QA validation queue</h3>
              <p className="text-xs text-ink mt-1">
                There are <strong className="text-ink">{qaTickets.length} tickets</strong> in the QA column waiting for verification & testing.
              </p>
            </div>
          </div>
          <Link
            href="/projects"
            className={buttonVariants()}
          >
            <span>Open QA board</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {user?.role === "devops" && (
        <div className="p-5 rounded-card bg-surface border border-warning-text/35 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-colors">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-control bg-warning-soft border border-warning-text/35 text-warning-text">
              <Rocket className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">DevOps pipeline monitor</h3>
              <p className="text-xs text-ink mt-1">
                Latest release: <strong className="text-ink">{latestDeploy ? `${latestDeploy.project_name} (${latestDeploy.environment}) - ${valueLabel(latestDeploy.status)}` : "No releases yet"}</strong>.
              </p>
            </div>
          </div>
          <Link
            href="/deployments"
            className={buttonVariants({ variant: "secondary" })}
          >
            <span>Manage deployments</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Multi-Agent Orchestration & RAG Cluster Overview */}
      {agentCluster && (
        <div className="rounded-card bg-surface border border-line p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse"></span>
              <Bot className="h-4 w-4 text-ink-muted" />
              <h3 className="text-sm font-bold text-ink">
                LangGraph multi-agent cluster active
              </h3>
              <span className="text-caption font-bold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm">
                {agentCluster.total_agent_seats} specialist seats
              </span>
            </div>
            <p className="text-xs text-ink-muted font-medium">
              Orchestration: <strong className="text-ink">{agentCluster.orchestration_framework}</strong> · RAG: <strong className="text-ink">{agentCluster.vector_store} {agentCluster.rag_embeddings_count !== undefined ? `(${agentCluster.rag_embeddings_count} chunks)` : ""}</strong> · Traces: <strong className="text-ink">{agentCluster.observability}</strong>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <span className="text-caption text-ink-muted block font-medium">Autonomous swarms</span>
              <span className="text-sm font-bold text-ink">
                {agentCluster.total_swarms_executed} Run{agentCluster.total_swarms_executed === 1 ? "" : "s"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowSwarmModal(true)}
              className={buttonVariants({ variant: "secondary" })}
              aria-label="Run autonomous multi-agent swarm"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Run swarms</span>
            </button>
          </div>
        </div>
      )}

      {/* Main SuperStat KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Active projects" value={projects.length} icon={FolderKanban} subtitle="All workspace initiatives" />
        <StatCard label="Open tickets" value={openTickets.length} icon={ListTodo} subtitle={`${tasks.filter(t => t.status === 'done').length} completed`} />
        <StatCard label="Assigned to me" value={myTickets.length} icon={User} subtitle="Your active backlog" />
        <StatCard label="Deployments" value={deployments.length} icon={Rocket} subtitle={latestDeploy ? `Last: ${latestDeploy.environment}` : "No deployments"} />
      </div>

      {/* 2-Column Content Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Left Column: Tickets Assigned to Me */}
        <section className="rounded-card border border-line bg-surface p-6 space-y-4 transition-colors">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <ListTodo className="h-4 w-4 text-ink-muted" />
              <span>My assigned tickets</span>
            </h2>
            <span className="text-xs font-bold text-ink-muted bg-surface-raised px-2.5 py-0.5 rounded-sm border border-line">
              {myTickets.length} total
            </span>
          </div>

          {myTickets.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-line rounded-control bg-bg space-y-1">
              <CheckCircle2 className="h-6 w-6 text-success-text mx-auto mb-1" />
              <p className="text-xs font-bold text-ink">All caught up</p>
              <p className="text-caption text-ink-muted">No open tickets assigned to you right now.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myTickets.slice(0, 6).map((t) => {
                const typeInfo = TASK_TYPE_STYLES[t.task_type || "task"];
                const priorityInfo = PRIORITY_STYLES[t.priority || "medium"];
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-control border border-line p-3.5 bg-bg hover:bg-surface-raised hover:border-line-strong transition"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {typeInfo.icon}
                        <span className="truncate text-xs font-bold text-ink">{t.title}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-caption text-ink-muted font-medium">{t.project_name || "Project"}</span>
                        {t.due_date && (
                          <span className="text-caption text-warning-text font-medium flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 inline" /> Due {t.due_date}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge className={priorityInfo.style}>{priorityInfo.label}</Badge>
                      <span className="text-caption font-bold text-ink-muted bg-surface border border-line px-2 py-0.5 rounded-sm">
                        {TASK_STATUS_LABELS[t.status]}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Real-Time Audit Activity Feed */}
        <section className="rounded-card border border-line bg-surface p-6 space-y-4 transition-colors">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <Activity className="h-4 w-4 text-success-text" />
              <span>Real-time audit trail</span>
            </h2>
            <span className="text-xs font-mono text-success-text bg-success-soft border border-success-text/35 px-2 py-0.5 rounded-sm">
              Live feed
            </span>
          </div>

          <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1">
            {activityFeed.length === 0 ? (
              <p className="text-xs text-ink-muted py-8 text-center">No recent activity logged.</p>
            ) : (
              activityFeed.slice(0, 8).map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-control border border-line bg-bg flex items-start gap-3 text-xs"
                >
                  <Avatar name={a.actor_name || "System"} size={28} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink truncate">{a.actor_name || "System"}</span>
                      <span className="text-caption text-ink-muted font-mono">
                        {new Date(a.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <div className="text-ink-muted text-caption mt-0.5">
                      {a.action === "created"
                        ? `Created ticket: ${a.task_title}`
                        : a.action === "status_changed"
                        ? `Moved ticket ${a.task_title} to ${(a.details as { to?: string })?.to || "new status"}`
                        : a.action === "qa_validated"
                        ? `QA approved: ${a.task_title}`
                        : a.action === "qa_rejected"
                        ? `QA rejected: ${a.task_title}`
                        : a.action}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <SwarmRunnerModal
        isOpen={showSwarmModal}
        onClose={() => setShowSwarmModal(false)}
      />
    </div>
  );
}
