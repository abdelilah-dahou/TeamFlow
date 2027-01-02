"use client";

import { useState } from "react";
import Link from "next/link";
import { Bot } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  useActivityFeed,
  useAgentClusterStatus,
  useDeployments,
  useProjects,
  useSeoAudits,
  useTasks,
} from "@/lib/queries";
import { AtAGlance } from "@/components/dashboard/at-a-glance";
import { FirstSteps } from "@/components/dashboard/first-steps";
import { FlowOverview } from "@/components/dashboard/flow-overview";
import { MyTickets } from "@/components/dashboard/my-tickets";
import { RecentChanges } from "@/components/dashboard/recent-changes";
import { SwarmRunnerModal } from "@/components/SwarmRunnerModal";
import { Button, buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import type { User } from "@/lib/types";
import DashboardLoading from "./loading";

function greeting(user: User | null, isNew: boolean) {
  return {
    title: `Welcome, ${user?.name?.split(" ")[0] || "and good to see you"}`,
    description: isNew ? "This workspace is new and empty." : `What is going on in ${user?.organization_name || "your workspace"}.`,
  };
}

export default function DashboardPage() {
  const { user } = useAuth();
  const projects = useProjects();
  const tasks = useTasks();
  const deployments = useDeployments();
  const { data: seoAudits = [] } = useSeoAudits();
  const { data: activityFeed = [] } = useActivityFeed();
  const { data: agentCluster = null } = useAgentClusterStatus();
  const [showSwarmModal, setShowSwarmModal] = useState(false);

  const needed = [projects, tasks, deployments];
  if (needed.some((query) => query.isError && !query.data)) {
    return <LoadError what="The dashboard" onRetry={() => needed.forEach((query) => void query.refetch())} />;
  }
  if (!projects.data || !tasks.data || !deployments.data) return <DashboardLoading />;

  const isNew = projects.data.length === 0;
  const mine = tasks.data.filter((task) => task.assignee === user?.id && task.status !== "done");

  return (
    <>
      <PageHeader
        {...greeting(user, isNew)}
        actions={
          !isNew && (
            <>
              {agentCluster && (
                <Button variant="secondary" onClick={() => setShowSwarmModal(true)}>
                  <Bot className="h-4 w-4" aria-hidden="true" />
                  <span>Run agents</span>
                </Button>
              )}
              <Link href="/projects" className={buttonVariants()}>
                Open projects
              </Link>
            </>
          )
        }
      />
      {isNew ? (
        <FirstSteps />
      ) : (
        <div className="space-y-4">
          <FlowOverview tasks={tasks.data} userId={user?.id} />
          <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
            <MyTickets tickets={mine} />
            <AtAGlance projects={projects.data} latest={deployments.data[0]} audits={seoAudits} agents={agentCluster} />
          </div>
          <RecentChanges items={activityFeed} />
        </div>
      )}
      <SwarmRunnerModal isOpen={showSwarmModal} onClose={() => setShowSwarmModal(false)} />
    </>
  );
}
