"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  ListChecks,
} from "lucide-react";
import { toast } from "sonner";

export interface ValidationItem {
  id: string;
  label: string;
  category?: "security" | "functionality" | "accessibility" | "performance";
  passed: boolean;
  blocker?: boolean;
  notes?: string;
}

export interface ValidationContractData {
  title?: string;
  summary?: string;
  qa_agent_name?: string;
  qa_status: "passed" | "rejected" | "pending";
  items: ValidationItem[];
  automated_tests_total?: number;
  automated_tests_passed?: number;
  coverage_percentage?: number;
  langfuse_trace_id?: string;
}

export function ValidationContractCard({
  contract,
  interactive = true,
  onStatusChange,
}: {
  contract: ValidationContractData;
  interactive?: boolean;
  onStatusChange?: (updatedItems: ValidationItem[]) => void;
}) {
  const [items, setItems] = useState<ValidationItem[]>(contract.items || []);
  const [isExpanded, setIsExpanded] = useState(true);

  const passedCount = items.filter((i) => i.passed).length;
  const totalCount = items.length;
  const isFullyPassed = totalCount > 0 && passedCount === totalCount;
  const hasBlocker = items.some((i) => !i.passed && i.blocker);

  const toggleItem = (id: string) => {
    if (!interactive) return;
    const updated = items.map((i) => (i.id === id ? { ...i, passed: !i.passed } : i));
    setItems(updated);
    if (onStatusChange) onStatusChange(updated);
    toast.success("Validation contract updated");
  };

  return (
    <div className="rounded-card border border-line bg-surface shadow-float overflow-hidden transition-all duration-200">
      {/* Contract Header */}
      <div className="flex items-center justify-between p-4 bg-bg border-b border-line">
        <div className="flex items-center gap-3">
          <div
            className={`h-9 w-9 rounded-control flex items-center justify-center border ${
              isFullyPassed
                ? "bg-success-soft border-success-text/35 text-success-text"
                : hasBlocker
                ? "bg-red-soft border-red-line text-red-text"
                : "bg-warning-soft border-warning-text/35 text-warning-text"
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-ink">
                {contract.title || "QA validation contract · Definition of done"}
              </h4>
              <span
                className={`text-caption font-mono font-bold px-2 py-0.5 rounded-sm border ${
                  isFullyPassed
                    ? "bg-success-soft text-success-text border-success-text/35"
                    : hasBlocker
                    ? "bg-red-soft text-red-text border-red-line"
                    : "bg-warning-soft text-warning-text border-warning-text/35"
                }`}
              >
                {isFullyPassed ? "Accepted" : hasBlocker ? "QA rejected" : "Reviewing"}
              </span>
            </div>
            <p className="text-caption text-ink-muted mt-0.5">
              {contract.summary || "Autonomous QA decision gate checks against acceptance criteria."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {contract.coverage_percentage !== undefined && (
            <span className="text-caption font-mono px-2.5 py-1 rounded-control bg-surface-raised border border-line text-ink font-semibold">
              Coverage: <span className="font-mono text-ink">{contract.coverage_percentage}%</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 rounded-control text-ink-muted hover:text-ink hover:bg-surface-raised transition cursor-pointer"
            aria-label={isExpanded ? "Collapse contract" : "Expand contract"}
          >
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Contract Body */}
      {isExpanded && (
        <div className="p-4 space-y-3">
          {/* Progress Overview Bar */}
          <div className="space-y-1.5 bg-bg p-3 rounded-control border border-line">
            <div className="flex justify-between text-caption font-mono font-semibold text-ink-muted">
              <span className="flex items-center gap-1.5">
                <ListChecks className="h-3.5 w-3.5 text-ink-muted" />
                <span>Verification score</span>
              </span>
              <span className={isFullyPassed ? "text-success-text font-bold" : "text-warning-text font-bold"}>
                {passedCount} of {totalCount} Criteria satisfied ({totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : 0}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-raised">
              <div
                className={`h-full transition-all duration-300 ${
                  isFullyPassed ? "bg-success-text" : hasBlocker ? "bg-red-hover" : "bg-warning-text"
                }`}
                style={{ width: `${totalCount > 0 ? (passedCount / totalCount) * 100 : 0}%` }}
              />
            </div>
          </div>

          {/* Checklist Items */}
          <div className="space-y-2">
            {items.map((item) => (
              <div
                key={item.id}
                onClick={() => toggleItem(item.id)}
                className={`group flex items-start gap-3 p-3 rounded-control border transition-all ${
                  interactive ? "cursor-pointer hover:border-line-strong" : ""
                } ${
                  item.passed
                    ? "bg-bg border-line"
                    : item.blocker
                    ? "bg-red-soft border-red-line"
                    : "bg-bg border-line"
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {item.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-success-text" />
                  ) : item.blocker ? (
                    <XCircle className="h-4 w-4 text-ink-muted" />
                  ) : (
                    <Clock className="h-4 w-4 text-warning-text" />
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        item.passed ? "text-ink-muted line-through opacity-80" : "text-ink"
                      }`}
                    >
                      {item.label}
                    </span>
                    {item.blocker && (
                      <span className="text-caption font-bold px-1.5 py-0.5 rounded-sm bg-surface-raised border border-line text-ink-muted">
                        Blocker
                      </span>
                    )}
                    {item.category && (
                      <span className="text-caption font-mono text-ink-muted bg-surface-raised px-1.5 py-0.5 rounded-sm border border-line capitalize">
                        {item.category}
                      </span>
                    )}
                  </div>
                  {item.notes && (
                    <p className="text-caption text-ink-muted mt-1 font-mono">{item.notes}</p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Footer with sign-off details */}
          <div className="flex items-center justify-between pt-2 border-t border-line text-caption text-ink-muted font-mono">
            <span>Inspector: {contract.qa_agent_name || "QA agent"}</span>
            {contract.automated_tests_total !== undefined && (
              <span>
                Automated suite: {contract.automated_tests_passed || 0}/{contract.automated_tests_total} passed
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
