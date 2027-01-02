"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabBar } from "@/components/ui/tab-bar";
import type { Task, TaskStatus } from "@/lib/types";
import { STAGES } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { TicketCard } from "./ticket-card";

interface BoardProps {
  /** The tickets that match the filters. */
  tickets: Task[];
  onOpen: (ticket: Task) => void;
  onMove: (ticket: Task, to: TaskStatus) => void;
  onAdd: (stage: TaskStatus) => void;
}

/** The five stages beside each other, joined by the line every ticket follows. A phone shows one stage at a time. */
export function Board({ tickets, onOpen, onMove, onAdd }: BoardProps) {
  const [shown, setShown] = useState<TaskStatus>("todo");
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const inStage = (stage: TaskStatus) => tickets.filter((t) => t.status === stage).sort((a, b) => a.order - b.order);

  const drop = (stage: TaskStatus) => {
    if (dragged) onMove(dragged, stage);
    setDragged(null);
    setOver(null);
  };

  return (
    <>
      <TabBar
        label="Stage"
        className="mb-4 md:hidden"
        items={STAGES.map(({ value, label }) => ({ value, label: `${label} ${inStage(value).length}` }))}
        value={shown}
        onChange={setShown}
      />
      <div className="overflow-x-auto pb-2 max-md:contents">
        <div className="grid items-stretch gap-3 md:grid-cols-[repeat(5,minmax(11.25rem,1fr))]">
          {STAGES.map(({ value: stage, label }, index) => {
            const own = inStage(stage);
            return (
              <section
                key={stage}
                aria-label={label}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOver(stage);
                }}
                onDrop={() => drop(stage)}
                className={cn("min-w-0 flex-col", stage === shown ? "flex" : "hidden md:flex")}
              >
                <div className="max-md:hidden">
                  <div className="relative flex h-3 items-center" aria-hidden="true">
                    <span className={cn("h-2 w-2 shrink-0 rounded-full", own.length ? "bg-ink" : "bg-line-strong")} />
                    {index < STAGES.length - 1 && <span className="absolute left-3 right-[-0.5rem] h-0.5 bg-line" />}
                  </div>
                  <div className="flex h-10 items-center gap-2">
                    <h2 className="font-sans text-xs font-semibold text-ink">{label}</h2>
                    <span className="text-xs tabular-nums text-ink-muted">{own.length}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="ml-auto text-ink-muted"
                      aria-label={`Add a ticket to ${label}`}
                      title={`Add a ticket to ${label}`}
                      onClick={() => onAdd(stage)}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <div
                  className={cn(
                    "flex flex-1 flex-col gap-2 rounded-card md:min-h-64",
                    dragged && over === stage && dragged.status !== stage && "outline-2 outline-dashed outline-line-strong"
                  )}
                >
                  {own.map((ticket) => (
                    <TicketCard
                      key={ticket.id}
                      ticket={ticket}
                      onOpen={() => onOpen(ticket)}
                      onDragStart={() => setDragged(ticket)}
                      onDragEnd={() => {
                        setDragged(null);
                        setOver(null);
                      }}
                    />
                  ))}
                  {own.length === 0 && (
                    <p className="rounded-card border border-dashed border-line px-3 py-6 text-center text-caption text-ink-muted">No tickets here</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}
