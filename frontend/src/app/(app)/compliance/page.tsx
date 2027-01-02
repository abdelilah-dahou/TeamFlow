"use client";

import { useEffect, useState } from "react";
import { SearchCheck } from "lucide-react";
import { toast } from "sonner";
import { AuditCard } from "@/components/audits/audit-card";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadError } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import { apiErrorDetail, apiFetch, normalizeList } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Project, SEOAudit } from "@/lib/types";
import ComplianceLoading from "./loading";

const MAY_AUDIT = ["seo", "tech_lead", "ceo", "admin"];

export default function CompliancePage() {
  const { user } = useAuth();
  const [audits, setAudits] = useState<SEOAudit[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasFailed, setHasFailed] = useState(false);
  const [running, setRunning] = useState(false);
  const [url, setUrl] = useState("");
  const [selectedAuditForTask, setSelectedAuditForTask] = useState<{ auditId: number; issueIdx: number } | null>(null);
  const [targetProjectId, setTargetProjectId] = useState<number | "">("");

  const canAudit = MAY_AUDIT.includes(user?.role ?? "");

  function load() {
    Promise.all([
      apiFetch<unknown>("/seo/audits/"),
      apiFetch<unknown>("/projects/").catch(() => []),
    ])
      .then(([a, p]) => {
        setHasFailed(false);
        setAudits(normalizeList<SEOAudit>(a));
        const projs = normalizeList<Project>(p);
        setProjects(projs);
        if (projs.length > 0) {
          setTargetProjectId((prev) => (prev ? prev : projs[0].id));
        }
      })
      .catch((err) => {
        console.error("Error loading SEO audits", err);
        setHasFailed(true);
      })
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
      toast.success(`${url} is checked`);
    } catch (err) {
      toast.error(apiErrorDetail(err, "The page could not be checked."));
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
      toast.success("The ticket is on the board");
      setSelectedAuditForTask(null);
    } catch {
      toast.error("The ticket could not be made.");
    }
  };

  if (loading) return <ComplianceLoading />;
  if (hasFailed && !audits.length) return <LoadError what="The audits" onRetry={load} />;

  const closeDialog = () => setSelectedAuditForTask(null);

  return (
    <>
      <PageHeader
        title="SEO audits"
        description="Reads a public page the way a search engine does, and says what to put right."
        actions={
          canAudit && (
            <form onSubmit={handleRunAudit} className="flex w-full gap-2 sm:w-auto">
              <Input
                type="url"
                required
                aria-label="Address of the page"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://yourwebsite.com"
                className="min-w-0 flex-1 sm:w-72"
              />
              <Button type="submit" isLoading={running}>
                {running ? "Checking…" : "Check the page"}
              </Button>
            </form>
          )
        }
      />
      {audits.length === 0 ? (
        <EmptyState
          icon={SearchCheck}
          title="No page checked yet"
          text={
            canAudit
              ? "Type the address of a page of yours above. You get a score and a list of things to put right, which you can turn into tickets."
              : "When an owner or admin checks a page, its score and what to put right appear here."
          }
        />
      ) : (
        <div className="space-y-4">
          {audits.map((audit) => (
            <AuditCard key={audit.id} audit={audit} onTicket={(issueIdx) => setSelectedAuditForTask({ auditId: audit.id, issueIdx })} />
          ))}
        </div>
      )}

      <Modal
        isOpen={selectedAuditForTask !== null}
        onClose={closeDialog}
        title="Make a ticket"
        description="What was found, and how to put it right, goes on the board you choose."
        maxWidth="md"
      >
        {projects.length === 0 ? (
          <p className="text-sm text-ink-muted">There is no project to put it on yet. Make one first.</p>
        ) : (
          <Field label="Project">
            <Select value={targetProjectId} onChange={(e) => setTargetProjectId(Number(e.target.value))}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <ModalActions>
          <Button variant="ghost" onClick={closeDialog}>
            Cancel
          </Button>
          <Button onClick={handleCreateTaskFromIssue} disabled={!targetProjectId}>
            Add to the board
          </Button>
        </ModalActions>
      </Modal>
    </>
  );
}
