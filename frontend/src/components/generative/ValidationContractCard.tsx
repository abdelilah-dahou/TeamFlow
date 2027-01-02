"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { ProgressTrack } from "@/components/ui/track";
import { StatusDot } from "@/lib/ui";
import { cn, valueLabel } from "@/lib/utils";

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
}

interface ValidationContractCardProps {
  contract: ValidationContractData;
  interactive?: boolean;
  onStatusChange?: (updatedItems: ValidationItem[]) => void;
}

/** What has to be true before something is done, each point with its tick. */
export function ValidationContractCard({ contract, interactive = true, onStatusChange }: ValidationContractCardProps) {
  const [items, setItems] = useState<ValidationItem[]>(contract.items || []);
  const passed = items.filter((item) => item.passed).length;
  const isComplete = items.length > 0 && passed === items.length;
  const isBlocked = items.some((item) => !item.passed && item.blocker);

  const toggleItem = (id: string) => {
    const updated = items.map((item) => (item.id === id ? { ...item, passed: !item.passed } : item));
    setItems(updated);
    onStatusChange?.(updated);
    toast.success("Criteria updated");
  };

  return (
    <section className="rounded-card border border-line bg-surface text-xs">
      <header className="p-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <h4 className="text-base font-bold text-ink">{contract.title || "Acceptance criteria"}</h4>
          {isComplete ? (
            <StatusDot dot="bg-success-text">All met</StatusDot>
          ) : (
            <StatusDot dot={isBlocked ? "bg-red" : "bg-line-strong"}>{isBlocked ? "Something blocks it" : "Not yet"}</StatusDot>
          )}
        </div>
        {contract.summary && <p className="mt-0.5 text-ink-muted">{contract.summary}</p>}
        <div className="mt-3 flex items-center gap-3">
          <ProgressTrack className="flex-1" value={items.length ? (passed / items.length) * 100 : 0} label="Criteria met" />
          <span className="shrink-0 tabular-nums text-ink-muted">
            {passed} of {items.length}
          </span>
        </div>
      </header>
      <ul className="divide-y divide-line border-t border-line">
        {items.map((item) => (
          <li key={item.id}>
            <label className={cn("flex min-h-11 items-start gap-3 px-4 py-3", interactive && "cursor-pointer hover:bg-surface-raised")}>
              <input
                type="checkbox"
                className="peer sr-only"
                checked={item.passed}
                disabled={!interactive}
                onChange={() => toggleItem(item.id)}
              />
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-sm border peer-focus-visible:ring-2 peer-focus-visible:ring-focus",
                  item.passed ? "border-success-text bg-success-soft text-success-text" : "border-line-strong"
                )}
              >
                {item.passed && <Check className="h-3.5 w-3.5" />}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-ink">{item.label}</span>
                <span className="block text-caption text-ink-muted">
                  {item.category && valueLabel(item.category)}
                  {item.blocker && !item.passed && <span className="text-red-text">{item.category ? ", blocks the release" : "Blocks the release"}</span>}
                </span>
                {item.notes && <span className="block break-words text-caption text-ink-muted">{item.notes}</span>}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <footer className="flex flex-wrap gap-x-4 border-t border-line px-4 py-2.5 text-caption text-ink-muted">
        <span>Checked by: {contract.qa_agent_name || "QA agent"}</span>
        {contract.automated_tests_total !== undefined && (
          <span>
            Tests: {contract.automated_tests_passed || 0} of {contract.automated_tests_total} passed
          </span>
        )}
        {contract.coverage_percentage !== undefined && <span>Coverage: {contract.coverage_percentage}%</span>}
      </footer>
    </section>
  );
}
