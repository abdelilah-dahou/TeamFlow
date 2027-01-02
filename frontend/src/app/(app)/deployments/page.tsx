"use client";

import { useState } from "react";
import Link from "next/link";
import { Rocket } from "lucide-react";
import { LogsDialog, NewDeploymentDialog, RollBackDialog } from "@/components/deployments/deployment-dialogs";
import { DeploymentRow } from "@/components/deployments/deployment-row";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState, LoadError } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/lib/auth";
import { useDeployments, useProjects } from "@/lib/queries";
import type { Deployment } from "@/lib/types";
import DeploymentsLoading from "./loading";

const MAY_DEPLOY = ["devops", "tech_lead", "ceo", "admin"];

export default function DeploymentsPage() {
  const { user } = useAuth();
  const { data: deployments = [], isLoading: dLoading, isError, refetch } = useDeployments();
  const { data: projects = [], isLoading: pLoading } = useProjects();
  const [isDeploying, setIsDeploying] = useState(false);
  const [logsOf, setLogsOf] = useState<Deployment | null>(null);
  const [rollBackTo, setRollBackTo] = useState<Deployment | null>(null);

  const canDeploy = MAY_DEPLOY.includes(user?.role ?? "");
  const mayRollBack = (d: Deployment) => canDeploy && d.status === "success" && Boolean(d.commit_sha);

  if (dLoading || pLoading) return <DeploymentsLoading />;
  if (isError && !deployments.length) return <LoadError what="The deployments" onRetry={() => void refetch()} />;

  return (
    <>
      <PageHeader
        title="Deployments"
        description="Every version that was sent to staging or production, with its log."
        actions={
          canDeploy &&
          projects.length > 0 && (
            <Button onClick={() => setIsDeploying(true)}>
              <Rocket className="h-4 w-4" aria-hidden="true" />
              <span>New deployment</span>
            </Button>
          )
        }
      />
      {deployments.length === 0 ? (
        <NothingDeployed canDeploy={canDeploy} hasProjects={projects.length > 0} onDeploy={() => setIsDeploying(true)} />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {deployments.map((d) => (
            <DeploymentRow key={d.id} deployment={d} onLogs={() => setLogsOf(d)} onRollBack={mayRollBack(d) ? () => setRollBackTo(d) : undefined} />
          ))}
        </ul>
      )}
      {isDeploying && <NewDeploymentDialog projects={projects} onClose={() => setIsDeploying(false)} />}
      {logsOf && <LogsDialog deployment={logsOf} onClose={() => setLogsOf(null)} />}
      {rollBackTo && <RollBackDialog deployment={rollBackTo} onClose={() => setRollBackTo(null)} />}
    </>
  );
}

function NothingDeployed({ canDeploy, hasProjects, onDeploy }: { canDeploy: boolean; hasProjects: boolean; onDeploy: () => void }) {
  if (!hasProjects) {
    return (
      <EmptyState icon={Rocket} title="Nothing to deploy yet" text="A deployment sends the code of a project to the place where people use it. It starts with a project.">
        <Link href="/projects" className={buttonVariants()}>
          Go to projects
        </Link>
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={Rocket}
      title="No deployments yet"
      text={
        canDeploy
          ? "Send a branch of a project with a GitHub repository to staging first. Its log and its state appear here."
          : "When somebody deploys a project of this workspace, its log and its state appear here."
      }
    >
      {canDeploy && <Button onClick={onDeploy}>Make the first deployment</Button>}
    </EmptyState>
  );
}
