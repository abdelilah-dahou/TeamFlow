"use client";

import { useState, useMemo } from "react";
import { useAuth } from "@/lib/auth";
import {
  useDeployments,
  useProjects,
  useTriggerDeploymentMutation,
  useRollbackDeploymentMutation,
} from "@/lib/queries";
import DeploymentsLoading from "./loading";
import type { Deployment } from "@/lib/types";
import { Avatar, Badge } from "@/lib/ui";
import { Rocket, Terminal, RotateCcw, AlertTriangle, GitBranch, X } from "lucide-react";
import { RepositoryNotice } from "@/components/RepositoryNotice";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { valueLabel } from "@/lib/utils";

const DEPLOY_STYLES: Record<string, string> = {
  queued: "bg-surface-raised text-ink-muted border-line",
  in_progress: "bg-warning-soft text-warning-text border-warning-text/35",
  success: "bg-success-soft text-success-text border-success-text/35",
  failed: "bg-red-soft text-red-text border-red-line",
  rolled_back: "bg-surface-raised text-ink-muted border-line",
  cancelled: "bg-surface-raised text-ink-muted border-line",
};

const ENV_BADGES: Record<string, string> = {
  dev: "bg-surface-raised text-ink-muted border-line",
  staging: "bg-info-soft text-info-text border-info-text/35 font-semibold",
  production: "bg-surface-raised text-ink-muted border-line font-bold",
};

function fmt(dt: string | null) {
  if (!dt) return "—";
  return new Date(dt).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DeploymentsPage() {
  const { user } = useAuth();
  const { data: deployments = [], isLoading: dLoading } = useDeployments();
  const { data: projects = [], isLoading: pLoading } = useProjects();
  const triggerMutation = useTriggerDeploymentMutation();
  const rollbackMutation = useRollbackDeploymentMutation();

  const loading = dLoading || pLoading;

  // Trigger modal
  const [showTriggerModal, setShowTriggerModal] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<number | "">("");
  const [selectedEnv, setSelectedEnv] = useState<"staging" | "production">("staging");
  const [selectedBranch, setSelectedBranch] = useState("main");

  // View logs modal
  const [activeLogDeployment, setActiveLogDeployment] = useState<Deployment | null>(null);

  const canDeploy =
    user?.role === "devops" ||
    user?.role === "tech_lead" ||
    user?.role === "ceo" ||
    user?.role === "admin";

  const effectiveProjectId = useMemo(() => {
    if (selectedProjectId) return selectedProjectId;
    return projects.length > 0 ? projects[0].id : "";
  }, [selectedProjectId, projects]);
  const needsRepository = projects.some((p) => p.id === effectiveProjectId && !p.github_repo);

  async function handleTrigger(e: React.FormEvent) {
    e.preventDefault();
    const pid = selectedProjectId || effectiveProjectId;
    if (!pid) return;
    try {
      await triggerMutation.mutateAsync({
        project: Number(pid),
        environment: selectedEnv,
        branch: selectedBranch,
      });
      setShowTriggerModal(false);
    } catch {
      // Error handled in mutation toast
    }
  }

  async function handleRollback(deploymentId: number) {
    try {
      await rollbackMutation.mutateAsync(deploymentId);
    } catch {
      // Handled in mutation toast
    }
  }

  if (loading) {
    return <DeploymentsLoading />;
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">
            Deployments & CI/CD pipelines
          </h1>
          <p className="text-xs text-ink-muted mt-1">
            Automated builds, environment status, release logs, and one-click rollbacks.
          </p>
        </div>

        {canDeploy && (
          <button
            onClick={() => setShowTriggerModal(true)}
            className={buttonVariants()}
          >
            <Rocket className="h-4 w-4" />
            <span>Trigger release</span>
          </button>
        )}
      </div>

      {/* Deployments Table */}
      <div className="overflow-hidden rounded-card border border-line bg-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-line bg-bg text-caption font-bold text-ink-muted">
            <tr>
              <th className="px-5 py-3.5">Project</th>
              <th className="px-5 py-3.5">Environment</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5">Branch & commit</th>
              <th className="px-5 py-3.5">Triggered by</th>
              <th className="px-5 py-3.5">Started at</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {deployments.map((d) => (
              <tr key={d.id} className="hover:bg-surface-raised transition">
                <td className="px-5 py-4 font-bold text-ink">
                  {d.project_name || `Project #${d.project}`}
                </td>
                <td className="px-5 py-4">
                  <Badge className={ENV_BADGES[d.environment] || ENV_BADGES.staging}>
                    {valueLabel(d.environment)}
                  </Badge>
                </td>
                <td className="px-5 py-4">
                  <Badge className={DEPLOY_STYLES[d.status] || DEPLOY_STYLES.queued}>
                    {valueLabel(d.status)}
                  </Badge>
                </td>
                <td className="px-5 py-4">
                  <span className="font-semibold text-ink flex items-center gap-1">
                    <GitBranch className="h-3.5 w-3.5 text-ink-muted" />
                    <span>{d.branch || "main"}</span>
                  </span>
                  <span className="font-mono text-caption text-ink-muted font-semibold">{d.commit_sha || "—"}</span>
                </td>
                <td className="px-5 py-4">
                  {d.triggered_by_detail ? (
                    <div className="flex items-center gap-2">
                      <Avatar name={d.triggered_by_detail.name} email={d.triggered_by_detail.email} size={22} />
                      <span className="text-ink font-medium">{d.triggered_by_detail.name}</span>
                    </div>
                  ) : (
                    <span className="text-ink-muted italic">Automated CI</span>
                  )}
                </td>
                <td className="px-5 py-4 text-ink-muted font-mono text-caption">{fmt(d.started_at)}</td>
                <td className="px-5 py-4 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => setActiveLogDeployment(d)}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      <span>Logs</span>
                    </button>
                    {canDeploy && d.status === "success" && d.commit_sha && (
                      <button
                        onClick={() => handleRollback(d.id)}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                        title="Rollback to this state"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Rollback</span>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {deployments.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-ink-muted font-medium">
                  No deployment logs recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Trigger Deployment Modal */}
      {showTriggerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-md rounded-modal bg-surface-overlay p-6 shadow-modal border border-line animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <h2 className="text-base font-bold text-ink flex items-center gap-2">
                <Rocket className="h-4 w-4 text-ink-muted" />
                <span>Trigger deployment pipeline</span>
              </h2>
              <button onClick={() => setShowTriggerModal(false)} className="text-ink-muted hover:text-ink cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTrigger} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Target project *</label>
                <select
                  required
                  value={effectiveProjectId}
                  onChange={(e) => setSelectedProjectId(Number(e.target.value))}
                  className={fieldClasses}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {needsRepository && (
                <RepositoryNotice>
                  This project has no GitHub repository, so there is nothing to deploy yet.
                </RepositoryNotice>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Environment *</label>
                <select
                  value={selectedEnv}
                  onChange={(e) => setSelectedEnv(e.target.value as "staging" | "production")}
                  className={fieldClasses}
                >
                  <option value="staging">Staging (Automatic test gate)</option>
                  <option value="production">Production (High availability cluster)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Git branch *</label>
                <input
                  required
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className={fieldClasses}
                />
              </div>

              {selectedEnv === "production" && (
                <div className="p-3 bg-warning-soft border border-warning-text/35 rounded-control text-xs text-warning-text font-medium flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-warning-text" />
                  <span>Production policy: all sprint tickets must be verified by QA before deployment.</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setShowTriggerModal(false)}
                  className={buttonVariants({ variant: "ghost" })}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={triggerMutation.isPending || needsRepository}
                  className={buttonVariants()}
                >
                  <Rocket className="h-3.5 w-3.5" />
                  <span>{triggerMutation.isPending ? "Deploying..." : "Start pipeline"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Build Logs Viewer Modal */}
      {activeLogDeployment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-2xl rounded-modal bg-surface-overlay text-ink p-6 shadow-modal border border-line animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-ink-muted" />
                  <span>Build & execution logs</span>
                </h3>
                <span className="text-xs text-ink-muted">
                  {activeLogDeployment.project_name} ({activeLogDeployment.environment}) — {activeLogDeployment.commit_sha || "no commit recorded"}
                </span>
              </div>
              <button
                onClick={() => setActiveLogDeployment(null)}
                className="text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto font-mono text-xs text-success-text bg-bg p-4 rounded-control leading-relaxed whitespace-pre-wrap border border-line">
              {activeLogDeployment.logs || "No logs recorded yet."}
            </div>

            <div className="mt-4 flex justify-between items-center text-xs text-ink-muted border-t border-line pt-3">
              <span>Duration: {activeLogDeployment.duration_seconds ? `${activeLogDeployment.duration_seconds} seconds` : "—"}</span>
              <button
                onClick={() => setActiveLogDeployment(null)}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
