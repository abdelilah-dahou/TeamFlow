"use client";

import React from "react";
import {
  GitPullRequest,
  GitMerge,
  GitBranch,
  ArrowRight,
  ExternalLink,
  FileCode,
  Sparkles,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { safeExternalHref } from "@/lib/safe-url";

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

export function PullRequestCard({
  data,
}: {
  data: PullRequestData;
}) {
  const { status } = data;

  return (
    <div className="rounded-card border border-line bg-surface shadow-float overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between p-4 bg-bg border-b border-line">
        <div className="flex items-center gap-3">
          <div
            className={`h-9 w-9 rounded-control flex items-center justify-center border ${
              status === "merged"
                ? "bg-surface-raised border-line text-ink-muted"
                : "bg-red-soft border-red-line text-red-text"
            }`}
          >
            {status === "merged" ? (
              <GitMerge className="h-5 w-5" />
            ) : (
              <GitPullRequest className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-ink">
                {data.title || "GitHub pull request generated"}
              </h4>
              <span
                className={`text-caption font-mono font-bold px-2 py-0.5 rounded-sm border ${
                  status === "merged"
                    ? "bg-surface-raised text-ink-muted border-line"
                    : status === "open"
                    ? "bg-success-soft text-success-text border-success-text/35"
                    : "bg-surface-raised text-ink-muted border-line"
                }`}
              >
                {status === "merged" ? "Merged" : status === "open" ? "Open" : status}
              </span>
            </div>
            {(data.branch || data.target_branch) && (
              <div className="flex items-center gap-2 text-caption font-mono text-ink-muted mt-1">
                {data.branch && (
                  <span className="flex items-center gap-1 text-ink">
                    <GitBranch className="h-3.5 w-3.5 text-ink-muted" />
                    {data.branch}
                  </span>
                )}
                {data.branch && data.target_branch && (
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {data.target_branch && (
                  <span className="text-ink">{data.target_branch}</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Diff Stats */}
        <div className="flex items-center gap-2">
          {data.additions !== undefined && (
            <span className="text-caption font-mono font-bold text-success-text bg-success-soft border border-success-text/35 px-2 py-0.5 rounded-sm">
              +{data.additions}
            </span>
          )}
          {data.deletions !== undefined && (
            <span className="text-caption font-mono font-bold text-ink-muted bg-surface-raised border border-line px-2 py-0.5 rounded-sm">
              -{data.deletions}
            </span>
          )}
          {data.changed_files_count !== undefined && (
            <span className="text-caption font-mono text-ink-muted bg-surface-raised px-2 py-0.5 rounded-sm border border-line flex items-center gap-1">
              <FileCode className="h-3.5 w-3.5" />
              {data.changed_files_count} files
            </span>
          )}
        </div>
      </div>

      {/* Footer & Actions */}
      <div className="p-3 bg-bg flex items-center justify-between gap-3 border-t border-line">
        <div className="flex items-center gap-2 text-caption text-ink-muted">
          {(data.author_name || data.author_role) && (
            <>
              <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
              <span>
                Author: {data.author_name && data.author_role ? `${data.author_name} (${data.author_role})` : (data.author_name || data.author_role)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {safeExternalHref(data.pr_url) && (
            <a
              href={safeExternalHref(data.pr_url)!}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <span>View on GitHub</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
