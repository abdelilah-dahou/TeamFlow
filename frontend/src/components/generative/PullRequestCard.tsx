import { ArrowRight, ExternalLink, GitMerge, GitPullRequest } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { safeExternalHref } from "@/lib/safe-url";
import { StatusDot } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

export interface PullRequestData {
  pr_url?: string;
  pr_number?: number;
  title: string;
  branch?: string;
  target_branch?: string;
  author_name?: string;
  author_role?: string;
  additions?: number;
  deletions?: number;
  changed_files_count?: number;
  status: "open" | "merged" | "closed" | "draft";
  can_merge?: boolean;
}

const DOTS: Partial<Record<PullRequestData["status"], string>> = { open: "bg-info-text", merged: "bg-success-text" };

/** Who made it and how much it changes, as far as it is known. */
function factsOf(data: PullRequestData): string {
  const author = [data.author_name, data.author_role && data.author_name ? `(${data.author_role})` : data.author_role].filter(Boolean).join(" ");
  return [
    data.changed_files_count !== undefined && `${data.changed_files_count} files`,
    data.additions !== undefined && `${data.additions} lines added`,
    data.deletions !== undefined && `${data.deletions} removed`,
    author && `by ${author}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/** The branch it comes from and the one it goes into. */
function Branches({ from, into }: { from?: string; into?: string }) {
  if (!from && !into) return null;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1 font-mono">
      {from && <span className="break-all">{from}</span>}
      {from && into && <ArrowRight className="h-3.5 w-3.5" role="img" aria-label="into" />}
      {into && <span>{into}</span>}
    </span>
  );
}

/** A pull request on GitHub: what it changes and where it stands. */
export function PullRequestCard({ data }: { data: PullRequestData }) {
  const Icon = data.status === "merged" ? GitMerge : GitPullRequest;
  const url = safeExternalHref(data.pr_url);
  const facts = factsOf(data);
  return (
    <section aria-label="Pull request" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4 text-xs">
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
        <div className="min-w-0">
          <h4 className="text-base font-bold text-ink">{data.title || "Pull request"}</h4>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
            <StatusDot dot={DOTS[data.status] ?? "bg-line-strong"}>{valueLabel(data.status)}</StatusDot>
            <Branches from={data.branch} into={data.target_branch} />
            {facts && <span>{facts}</span>}
          </div>
        </div>
      </div>
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <span>View on GitHub</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
    </section>
  );
}
