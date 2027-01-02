import { Bot, GitPullRequest } from "lucide-react";
import { AgentRunCard, PullRequestCard } from "@/components/generative";
import { EmptyState } from "@/components/ui/empty-state";
import { safeExternalHref } from "@/lib/safe-url";
import type { AgentExecutionTrace, Task } from "@/lib/types";

interface AgentWorkProps {
  ticket: Task;
  /** The newest run on this ticket. */
  run: AgentExecutionTrace | null;
  canRun: boolean;
  /** What they do now, above what they did. */
  children: React.ReactNode;
}

/** What agents did on this ticket: now, the pull request, and the steps of the last run. */
export function AgentWork({ ticket, run, canRun, children }: AgentWorkProps) {
  const pullRequest = ticket.pr_url || run?.graph_state?.pr_url;
  return (
    <div className="space-y-5">
      {children}
      {pullRequest && (
        <PullRequestCard
          data={{
            pr_url: pullRequest,
            title: ticket.title,
            status: ticket.status === "done" ? "merged" : "open",
            ...(run?.graph_state?.branch ? { branch: run.graph_state.branch } : {}),
          }}
        />
      )}
      {run ? (
        <>
          <AgentRunCard
            data={{
              session_id: run.session_id,
              total_tokens: run.tokens_used,
              cost_usd: run.cost_usd,
              duration_seconds: run.duration_seconds,
            }}
          />
          <RunSteps run={run} />
          <ReadParts parts={run.graph_state?.retrieved_context ?? []} />
        </>
      ) : (
        <EmptyState
          icon={Bot}
          title="No agent has worked on this yet"
          text={
            canRun
              ? "Start one in the box above. Its steps, its cost and its pull request appear here."
              : "When one does, its steps, its cost and its pull request appear here."
          }
        />
      )}
    </div>
  );
}

function RunSteps({ run }: { run: AgentExecutionTrace }) {
  return (
    <section aria-label="Steps of the last run">
      <h3 className="mb-2 text-base font-bold">Steps</h3>
      <ol className="space-y-4 border-l-2 border-line pl-4">
        {run.steps?.map((step, index) => (
          <li key={index} className="text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-ink">{step.agent_role}</span>
              {Boolean(step.tokens) && <span className="text-caption tabular-nums text-ink-muted">{step.tokens} tokens</span>}
            </div>
            <p className="mt-0.5 text-ink">{step.message}</p>
            {safeExternalHref(step.pr_url) && (
              <a
                href={safeExternalHref(step.pr_url)!}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex max-w-full items-center gap-1.5 text-caption font-semibold text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink pointer-coarse:min-h-11"
              >
                <GitPullRequest className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{step.pr_url}</span>
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function ReadParts({ parts }: { parts: string[] }) {
  if (parts.length === 0) return null;
  return (
    <details className="rounded-card border border-line text-xs">
      <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold text-ink">
        What they read from the project ({parts.length} {parts.length === 1 ? "part" : "parts"})
      </summary>
      <div className="max-h-56 divide-y divide-line overflow-y-auto border-t border-line px-4 font-mono text-caption text-ink-muted">
        {parts.map((part, index) => (
          <p key={index} className="whitespace-pre-wrap break-words py-2">
            {part}
          </p>
        ))}
      </div>
    </details>
  );
}
