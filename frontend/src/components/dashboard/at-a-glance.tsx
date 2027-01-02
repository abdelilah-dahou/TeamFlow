import Link from "next/link";
import { Panel } from "@/components/ui/card";
import type { AgentClusterStatus, Deployment, Project, SEOAudit } from "@/lib/types";
import { valueLabel } from "@/lib/utils";

interface AtAGlanceProps {
  projects: Project[];
  latest?: Deployment;
  audits: SEOAudit[];
  agents: AgentClusterStatus | null;
}

function agentsText({ model_engine_status, worker_queue_status, total_swarms_executed: runs }: AgentClusterStatus): string {
  if (model_engine_status === "offline" || worker_queue_status === "offline") return "Not available right now";
  return runs ? `Ready, ${runs} ${runs === 1 ? "run" : "runs"} so far` : "Ready, no runs yet";
}

/** The rest of the workspace in one line each, with a link to the page that says more. */
export function AtAGlance({ projects, latest, audits, agents }: AtAGlanceProps) {
  const active = projects.filter((project) => project.status === "active").length;
  const score = audits.length ? Math.round(audits.reduce((sum, audit) => sum + (audit.score || 0), 0) / audits.length) : null;
  const rows = [
    { href: "/projects", name: "Projects", text: `${active} active of ${projects.length}` },
    {
      href: "/deployments",
      name: "Latest deployment",
      text: latest ? `${latest.project_name ?? "Project"} to ${latest.environment}: ${valueLabel(latest.status).toLowerCase()}` : "None yet",
    },
    { href: "/compliance", name: "SEO score, on average", text: score === null ? "No page checked yet" : `${score} of 100` },
    ...(agents ? [{ href: "/agents", name: "AI agents", text: agentsText(agents) }] : []),
  ];
  return (
    <Panel title="At a glance">
      <ul className="-mx-2 -my-1 divide-y divide-line">
        {rows.map(({ href, name, text }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-control px-2 py-2.5 text-xs hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
            >
              <span className="text-ink-muted">{name}</span>
              <span className="font-semibold text-ink">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
