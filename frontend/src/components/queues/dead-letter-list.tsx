"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiErrorDetail } from "@/lib/api";
import { DEAD_LETTER_LIMIT, searchDeadLetters, useDeadLetters, type QueueFilter } from "@/lib/queues";
import type { DeadLetterMessage, DLQSummary } from "@/lib/types";
import { DeadLetterTable } from "./dead-letter-table";
import { QueueNotice } from "./queue-notice";

const FILTERS: { value: QueueFilter; label: string; count: keyof DLQSummary }[] = [
  { value: "all", label: "All", count: "total" },
  { value: "pending", label: "Pending", count: "pending" },
  { value: "replayed", label: "Replayed", count: "replayed" },
  { value: "purged", label: "Purged", count: "purged" },
];

interface DeadLetterListProps {
  list: ReturnType<typeof useDeadLetters>;
  summary?: DLQSummary;
  filter: QueueFilter;
  onFilter: (filter: QueueFilter) => void;
  replayingId: number | null;
  onOpen: (message: DeadLetterMessage) => void;
  onReplay: (id: number) => void;
}

export function DeadLetterList({ list, summary, filter, onFilter, ...table }: DeadLetterListProps) {
  const [search, setSearch] = useState("");
  return (
    <section className="space-y-4" aria-label="Failed tasks">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap items-center gap-1">
          {FILTERS.map(({ value, label, count }) => (
            <Button
              key={value}
              variant={filter === value ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={filter === value}
              onClick={() => onFilter(value)}
            >
              {label}
              {summary && <span className="font-mono text-caption text-ink-muted">{summary[count]}</span>}
            </Button>
          ))}
        </div>
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search failed tasks"
            placeholder="Task, error or ID"
            className="w-full rounded-control border border-line-strong bg-surface py-1.5 pl-9 pr-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-focus"
          />
        </div>
      </div>
      <ListBody list={list} filter={filter} search={search} {...table} />
    </section>
  );
}

type ListBodyProps = Omit<DeadLetterListProps, "summary" | "onFilter"> & { search: string };

function ListBody({ list, filter, search, ...table }: ListBodyProps) {
  if (list.isPending) {
    return (
      <div role="status" className="space-y-3 rounded-control border border-line bg-surface p-6">
        <span className="sr-only">Loading failed tasks</span>
        {[1, 2, 3].map((row) => (
          <div key={row} className="h-10 animate-pulse rounded-control bg-surface-raised motion-reduce:animate-none" />
        ))}
      </div>
    );
  }
  if (list.isError) {
    return (
      <QueueNotice
        alert
        icon={AlertTriangle}
        title="Failed tasks could not be loaded"
        text={apiErrorDetail(list.error, "The server did not answer.")}
      >
        <Button variant="secondary" size="sm" isLoading={list.isFetching} onClick={() => void list.refetch()}>
          Try again
        </Button>
      </QueueNotice>
    );
  }
  const { results, count } = list.data;
  if (results.length === 0) {
    return (
      <QueueNotice
        icon={CheckCircle2}
        title={filter === "all" ? "No failed tasks" : `No ${filter} tasks`}
        text="Background tasks that fail are kept here, so you can read the error and run them again."
      />
    );
  }
  const shown = searchDeadLetters(results, search);
  return (
    <>
      {shown.length === 0 ? (
        <QueueNotice icon={Search} title="No match" text="No failed task in this list matches your search." />
      ) : (
        <DeadLetterTable messages={shown} {...table} />
      )}
      {count > results.length && (
        <p className="text-caption text-ink-muted">
          Showing the newest {DEAD_LETTER_LIMIT} of {count}. Search covers only these.
        </p>
      )}
    </>
  );
}
