import { Bot, Play, Workflow } from "lucide-react";
import { AiAccessNotice } from "@/components/AiAccessNotice";
import { RepositoryNotice } from "@/components/RepositoryNotice";
import { Button } from "@/components/ui/button";

interface AgentsBoxProps {
  hasRepository: boolean;
  /** The workspace's own agent this ticket is given to, if any. */
  agentName?: string;
  /** Where "Run" can do something. */
  canRun: boolean;
  isRunning: boolean;
  isRunningChain: boolean;
  onRun: () => void;
  onRunChain: () => void;
  /** What an agent is doing now, when one is at work. */
  working: string | null;
  onWatch: () => void;
  children?: React.ReactNode;
}

/** Puts AI agents to work on this ticket, and says what stands in the way when they cannot. */
export function AgentsBox(props: AgentsBoxProps) {
  const { hasRepository, agentName, canRun, isRunning, isRunningChain, onRun, onRunChain, working, onWatch, children } = props;
  const busy = isRunning || isRunningChain;
  return (
    <section aria-label="AI agents" className="rounded-card border border-line p-4">
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Bot className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        <span>AI agents & swarm</span>
      </h3>
      <p className="mt-0.5 text-xs text-ink-muted">
        {agentName ? `${agentName} can work on this ticket.` : "They write the code, open a pull request and test it."} Every run is kept on the ticket.
      </p>
      {canRun && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onRun} disabled={busy}>
            <Play className="h-4 w-4" aria-hidden="true" />
            <span className="max-w-48 truncate">{runLabel(isRunning, agentName)}</span>
          </Button>
          {hasRepository && (
            <Button variant="ghost" onClick={onRunChain} disabled={busy} title="One after the other: tech lead, backend, frontend, QA, merge, DevOps">
              <Workflow className="h-4 w-4" aria-hidden="true" />
              <span>{isRunningChain ? "Starting the chain…" : "Run the full chain"}</span>
            </Button>
          )}
        </div>
      )}
      <div className="mt-3 empty:hidden">
        <AiAccessNotice />
      </div>
      {!hasRepository && (
        <div className="mt-3">
          <RepositoryNotice>This project has no GitHub repository, so agents cannot write code for it.</RepositoryNotice>
        </div>
      )}
      {children}
      {working !== null && (
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3 text-xs" role="status">
          <span className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-success-text motion-reduce:animate-none" aria-hidden="true" />
            <span className="shrink-0 font-semibold text-ink">{agentName ?? "The PM agent"} is working</span>
            <span className="truncate text-ink-muted">{working}</span>
          </span>
          <Button variant="ghost" size="sm" onClick={onWatch}>
            Watch
          </Button>
        </div>
      )}
    </section>
  );
}

function runLabel(isRunning: boolean, agentName?: string): string {
  if (isRunning) return agentName ? `Running ${agentName}…` : "Running swarm…";
  return agentName ? `Run ${agentName}` : "Run swarm";
}
