"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiError, normalizeList } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { safeExternalHref } from "@/lib/safe-url";
import ComplianceLoading from "./loading";
import type { Project, SEOAudit } from "@/lib/types";
import { Badge } from "@/lib/ui";
import { toast } from "sonner";
import {
  SearchCheck,
  Zap,
  Smartphone,
  Gauge,
  CheckCircle2,
  ExternalLink,
  Plus,
  X,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn, valueLabel } from "@/lib/utils";

const SEVERITY_BADGES: Record<string, string> = {
  critical: "bg-red-soft text-red-text border-red-line font-bold",
  high: "bg-warning-soft text-warning-text border-warning-text/35 font-bold",
  medium: "bg-warning-soft text-warning-text border-warning-text/35 font-semibold",
  low: "bg-surface-raised text-ink-muted border-line",
};

export default function CompliancePage() {
  const { user } = useAuth();
  const [audits, setAudits] = useState<SEOAudit[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [url, setUrl] = useState("");
  const [selectedAuditForTask, setSelectedAuditForTask] = useState<{ auditId: number; issueIdx: number } | null>(null);
  const [targetProjectId, setTargetProjectId] = useState<number | "">("");

  const canAudit =
    user?.role === "seo" ||
    user?.role === "tech_lead" ||
    user?.role === "ceo" ||
    user?.role === "admin";

  function load() {
    Promise.all([
      apiFetch<unknown>("/seo/audits/"),
      apiFetch<unknown>("/projects/").catch(() => []),
    ])
      .then(([a, p]) => {
        setAudits(normalizeList<SEOAudit>(a));
        const projs = normalizeList<Project>(p);
        setProjects(projs);
        if (projs.length > 0) {
          setTargetProjectId((prev) => (prev ? prev : projs[0].id));
        }
      })
      .catch((err) => console.error("Error loading SEO audits", err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  const handleRunAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setRunning(true);
    try {
      const created = await apiFetch<SEOAudit>("/seo/audits/", {
        method: "POST",
        body: { url },
      });
      setAudits((prev) => [created, ...prev]);
      toast.success(`SEO & Core Web Vitals audit completed for ${url}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        toast.error("Permission denied: only SEO specialist, tech lead or CEO can run audits.");
      } else {
        toast.error("Failed to run SEO audit.");
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCreateTaskFromIssue = async () => {
    if (!selectedAuditForTask || !targetProjectId) return;
    try {
      await apiFetch(`/seo/audits/${selectedAuditForTask.auditId}/create_task/`, {
        method: "POST",
        body: {
          project_id: targetProjectId,
          issue_index: selectedAuditForTask.issueIdx,
        },
      });
      toast.success("Created ticket on project board from SEO issue");
      setSelectedAuditForTask(null);
    } catch {
      toast.error("Error creating ticket from SEO issue.");
    }
  };

  if (loading) {
    return <ComplianceLoading />;
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink">
            Technical SEO & performance audits
          </h1>
          <p className="text-xs text-ink-muted mt-1">
            Crawl metadata, check Core Web Vitals, and generate automated fix tickets.
          </p>
        </div>

        {canAudit && (
          <form onSubmit={handleRunAudit} className="flex gap-2 w-full md:w-auto">
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://yourwebsite.com"
              className={cn(fieldClasses, "flex-1 md:w-64")}
            />
            <button
              type="submit"
              disabled={running}
              className={buttonVariants({ className: "shrink-0" })}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>{running ? "Auditing..." : "Run audit"}</span>
            </button>
          </form>
        )}
      </div>

      {/* Audits Grid */}
      <div className="grid md:grid-cols-2 gap-6">
        {audits.map((a) => (
          <div
            key={a.id}
            className="bg-surface border border-line rounded-card p-6 space-y-5 hover:border-line-strong transition"
          >
            {/* Top score banner */}
            <div className="flex items-start justify-between border-b border-line pb-4">
              <div>
                <a
                  href={safeExternalHref(a.url) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold text-ink hover:text-ink transition text-base block truncate max-w-xs flex items-center gap-1"
                >
                  <span>{a.url}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <span className="text-xs text-ink-muted font-medium mt-0.5 block font-mono">
                  {new Date(a.created_at).toLocaleString()}
                </span>
              </div>
              <div className="flex items-center gap-2 bg-bg border border-line px-3 py-1.5 rounded-control">
                <span
                  className={`type-numeric ${
                    a.score >= 90
                      ? "text-success-text"
                      : a.score >= 70
                      ? "text-warning-text"
                      : "text-red-text"
                  }`}
                >
                  {a.score}
                </span>
                <div className="type-overline text-ink-muted leading-tight">
                  Health<br />Score
                </div>
              </div>
            </div>

            {/* Subscores */}
            <div className="grid grid-cols-4 gap-3 text-center bg-bg p-3 rounded-control border border-line">
              {a.metrics?.response_time_ms && (
                <div>
                  <div className="text-sm font-bold text-success-text flex items-center justify-center gap-1">
                    <Gauge className="h-3.5 w-3.5" />
                    <span>{a.metrics.response_time_ms} ms</span>
                  </div>
                  <div className="type-overline text-ink-muted mt-0.5">Response time</div>
                </div>
              )}
              <div>
                <div className="text-sm font-bold text-ink flex items-center justify-center gap-1">
                  <Gauge className="h-3.5 w-3.5" />
                  <span>{a.performance_score ?? "N/A"}</span>
                </div>
                <div className="type-overline text-ink-muted mt-0.5">Performance</div>
              </div>
              <div>
                <div className="text-sm font-bold text-success-text flex items-center justify-center gap-1">
                  <SearchCheck className="h-3.5 w-3.5" />
                  <span>{a.seo_score ?? "N/A"}</span>
                </div>
                <div className="type-overline text-ink-muted mt-0.5">SEO tags</div>
              </div>
              <div>
                <div className="text-sm font-bold text-ink-muted flex items-center justify-center gap-1">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>{a.mobile_score ?? "N/A"}</span>
                </div>
                <div className="type-overline text-ink-muted mt-0.5">Mobile speed</div>
              </div>
            </div>

            {/* Issues and Findings */}
            <div>
              <h4 className="text-caption font-bold mb-2.5 text-ink">
                Audit recommendations ({a.issues?.length || 0})
              </h4>
              {(!a.issues || a.issues.length === 0) ? (
                <p className="text-xs text-success-text font-bold py-2 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success-text" />
                  <span>Page passed all technical SEO and metadata standards</span>
                </p>
              ) : (
                <div className="space-y-2.5">
                  {a.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-bg border border-line rounded-control text-xs flex flex-col justify-between gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-ink leading-snug">
                          {issue.message}
                        </span>
                        <Badge className={SEVERITY_BADGES[issue.severity] || SEVERITY_BADGES.medium}>
                          {valueLabel(issue.severity)}
                        </Badge>
                      </div>

                      {issue.recommendation && (
                        <p className="text-caption text-ink-muted bg-surface p-2 rounded-control border border-line">
                          <strong className="text-ink">Fix:</strong> {issue.recommendation}
                        </p>
                      )}

                      <div className="flex justify-end pt-1">
                        <button
                          onClick={() => setSelectedAuditForTask({ auditId: a.id, issueIdx: idx })}
                          className="text-caption font-bold text-ink hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Create fix ticket</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {audits.length === 0 && (
          <div className="col-span-2 rounded-card border border-dashed border-line p-12 text-center text-ink-muted font-medium bg-surface space-y-2">
            <SearchCheck className="h-8 w-8 text-ink-muted mx-auto" />
            <p className="text-xs">No technical SEO audits recorded yet. Run your first crawl above.</p>
          </div>
        )}
      </div>

      {/* Convert Issue to Ticket Modal */}
      {selectedAuditForTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4">
          <div className="w-full max-w-sm rounded-modal bg-surface-overlay p-6 shadow-modal border border-line animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Create SEO task</h3>
              <button onClick={() => setSelectedAuditForTask(null)} className="text-ink-muted hover:text-ink cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-ink-muted">
              Select which project board to assign this fix ticket to.
            </p>
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink">Target project</label>
                <select
                  value={targetProjectId}
                  onChange={(e) => setTargetProjectId(Number(e.target.value))}
                  className={fieldClasses}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setSelectedAuditForTask(null)}
                  className="px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleCreateTaskFromIssue}
                  className={buttonVariants({ size: "sm" })}
                >
                  Add to board
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
