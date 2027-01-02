import { Check, ExternalLink, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProgressTrack } from "@/components/ui/track";
import { safeExternalHref } from "@/lib/safe-url";
import type { SEOAudit, SEOIssue } from "@/lib/types";
import { dayAndTime, StatusDot } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

const DOTS: Record<SEOIssue["severity"], string> = {
  critical: "bg-red",
  high: "bg-warning-text",
  medium: "bg-info-text",
  low: "bg-line-strong",
};

interface AuditCardProps {
  audit: SEOAudit;
  /** Makes a ticket of the finding at this place in the list. */
  onTicket: (issueIndex: number) => void;
}

/** What one check of a page found, and how to put it right. */
export function AuditCard({ audit, onTicket }: AuditCardProps) {
  const issues = audit.issues ?? [];
  const parts = [
    ["Response speed", audit.performance_score],
    ["Page tags", audit.seo_score],
    ["Set up for phones", audit.mobile_score],
  ] as const;
  return (
    <article className="rounded-card border border-line bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 p-4 sm:p-6">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-lg font-bold">
            <a
              href={safeExternalHref(audit.url) ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {audit.url}
              <ExternalLink className="ml-1.5 inline h-4 w-4 text-ink-muted" aria-hidden="true" />
            </a>
          </h2>
          <p className="text-xs text-ink-muted">
            Checked {dayAndTime(audit.created_at)}
            {Boolean(audit.metrics?.response_time_ms) && `, answered in ${audit.metrics?.response_time_ms} ms`}
          </p>
        </div>
        <p className="text-right">
          <span className="type-numeric text-ink">{audit.score}</span>
          <span className="text-sm text-ink-muted"> of 100</span>
        </p>
        <dl className="grid w-full gap-x-8 gap-y-2 sm:grid-cols-3">
          {parts.map(([name, score]) => (
            <div key={name}>
              <div className="flex justify-between text-xs">
                <dt className="text-ink-muted">{name}</dt>
                <dd className="font-semibold tabular-nums text-ink">{score ?? "Not checked"}</dd>
              </div>
              {score !== undefined && score !== null && <ProgressTrack value={score} label={name} />}
            </div>
          ))}
        </dl>
      </header>
      {issues.length === 0 ? (
        <p className="flex items-center gap-2 border-t border-line px-4 py-4 text-sm text-ink sm:px-6">
          <Check className="h-4 w-4 text-success-text" aria-hidden="true" />
          Nothing to put right on this page.
        </p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {issues.map((issue, index) => (
            <li key={index} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
              <div className="min-w-0 flex-1 basis-64">
                <StatusDot dot={DOTS[issue.severity] ?? DOTS.medium} className="text-ink-muted">
                  {valueLabel(issue.severity)}
                </StatusDot>
                <p className="text-sm font-semibold text-ink">{issue.message}</p>
                {issue.recommendation && <p className="mt-0.5 break-words text-xs text-ink-muted">{issue.recommendation}</p>}
              </div>
              <Button variant="secondary" size="sm" onClick={() => onTicket(index)}>
                <Ticket className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                <span>Make a ticket</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
