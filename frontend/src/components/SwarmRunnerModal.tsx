"use client";

import React, { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, textareaClasses } from "@/components/ui/input";
import { Modal, ModalActions } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { toast } from "sonner";
import { Play } from "lucide-react";
import { useProjects, useTasks } from "@/lib/queries";
import { executeSwarmChain, apiErrorDetail, getAgentTraces } from "@/lib/api";
import { useAgentStream } from "@/lib/useAgentStream";
import { AiAccessNotice } from "./AiAccessNotice";
import { RepositoryNotice } from "./RepositoryNotice";
import { AgentReasoningTerminal } from "./generative/AgentReasoningTerminal";
import type { AgentExecutionTrace, Project, Task } from "@/lib/types";
import { valueLabel } from "@/lib/utils";

export interface SwarmRunnerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwarmCompleted?: (taskId: number) => void;
}

function lacksRepository(projects?: Project[], task?: Task): boolean {
  const project = projects?.find((p) => p.id === task?.project);
  return Boolean(project && !project.github_repo);
}

function TicketOptions({ tickets }: { tickets: Task[] }) {
  if (tickets.length === 0) return <option disabled value="none">There are no open tickets</option>;
  return tickets.map((t) => (
    <option key={t.id} value={t.id}>
      {t.title} ({t.project_name || `project ${t.project}`})
    </option>
  ));
}

type Result = AgentExecutionTrace | { error: string };

function SwarmResult({ result }: { result: Result }) {
  if ("error" in result) {
    return (
      <p role="alert" className="rounded-control border border-red-line bg-red-soft p-3 text-sm text-red-text">
        {result.error}
      </p>
    );
  }
  const facts = [
    ["State", valueLabel(result.status)],
    ["Took", `${result.duration_seconds} s`],
    ["Tokens", result.tokens_used],
    ["Cost", `$${result.cost_usd}`],
  ];
  return (
    <dl aria-label="This run" className="grid grid-cols-2 gap-3 rounded-control border border-line bg-surface-sunken p-4 text-sm sm:grid-cols-4">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt className="text-xs text-ink-muted">{name}</dt>
          <dd className="font-semibold tabular-nums text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SwarmRunnerModal({
  isOpen,
  onClose,
  onSwarmCompleted,
}: SwarmRunnerModalProps) {
  const [instruction, setInstruction] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<number | "">("");
  const [isStarting, setIsStarting] = useState(false);
  /** The run that was started here and is still at work. */
  const [watching, setWatching] = useState<{ taskId: number; traceId: number } | null>(null);
  const isRunning = isStarting || watching !== null;
  const [resultTrace, setResultTrace] = useState<Result | null>(null);

  const { data: tasks } = useTasks();
  const { data: projects } = useProjects();
  const availableTasks = tasks?.filter((t) => t.status !== "done") || [];
  const needsRepository = lacksRepository(projects, availableTasks.find((t) => t.id === selectedTaskId));

  const showResult = useCallback(() => {
    if (!watching) return;
    getAgentTraces(watching.taskId)
      .then((traces) => setResultTrace((shown) => traces.find((t) => t.id === watching.traceId) ?? shown))
      .catch(() => {});
    setWatching(null);
  }, [watching]);

  const {
    events,
    isStreaming,
    activeTokens,
    activeAgent,
    activeTool,
    clearEvents
  } = useAgentStream({
    taskId: selectedTaskId ? Number(selectedTaskId) : undefined,
    autoConnect: watching !== null,
    onStreamComplete: showResult,
  });

  const handleClose = () => {
    if (isStarting) return;
    // A run goes on by itself on the server; only the watching ends here.
    setWatching(null);
    setInstruction("");
    setSelectedTaskId("");
    setResultTrace(null);
    clearEvents();
    onClose();
  };

  const runSwarm = async () => {
    if (!selectedTaskId) {
      toast.error("Choose a ticket first");
      return;
    }

    setIsStarting(true);
    setResultTrace(null);
    clearEvents();

    try {
      const res = await executeSwarmChain(Number(selectedTaskId), instruction);
      setResultTrace(res.trace);
      setWatching({ taskId: Number(selectedTaskId), traceId: res.trace.id });
      toast.success(res.message || "The agents have started");
      if (onSwarmCompleted) onSwarmCompleted(Number(selectedTaskId));
    } catch (err) {
      const msg = apiErrorDetail(err, "The agents could not start");
      toast.error(msg);
      setResultTrace({ error: msg });
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Run the agents on a ticket"
      description="They work on it one after another. What they do appears here while you watch, and stays in the ticket."
      maxWidth="3xl"
    >
      <div className="space-y-4">
        <Field label="Ticket" required>
          <Select
            value={selectedTaskId}
            onChange={(e) => setSelectedTaskId(e.target.value ? Number(e.target.value) : "")}
            disabled={isRunning}
          >
            <option value="">Choose a ticket</option>
            <TicketOptions tickets={availableTasks} />
          </Select>
        </Field>
        <Field label="What should they pay attention to?" hint="Not needed. The ticket itself is always read.">
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            disabled={isRunning}
            rows={2}
            className={textareaClasses}
          />
        </Field>

        <AiAccessNotice />
        {needsRepository && (
          <RepositoryNotice>
            This ticket&apos;s project has no GitHub repository, so agents cannot write code for it.
          </RepositoryNotice>
        )}
        {(events.length > 0 || isRunning) && (
          <AgentReasoningTerminal
            events={events}
            isStreaming={isStreaming}
            activeTokens={activeTokens}
            activeAgent={activeAgent}
            activeTool={activeTool}
            title="What the agents do now"
            showIfEmpty={true}
          />
        )}
        {resultTrace && <SwarmResult result={resultTrace} />}
      </div>
      <ModalActions>
        <Button variant="ghost" onClick={handleClose} disabled={isStarting}>
          Close
        </Button>
        <Button onClick={runSwarm} isLoading={isRunning} disabled={isRunning || !selectedTaskId || needsRepository}>
          {!isRunning && <Play className="h-4 w-4" aria-hidden="true" />}
          <span>{isRunning ? "Running…" : "Run swarm"}</span>
        </Button>
      </ModalActions>
    </Modal>
  );
}
