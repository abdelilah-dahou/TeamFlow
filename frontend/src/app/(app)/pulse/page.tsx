"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  Save,
  SquareCheckBig,
  TimerReset,
  Trash2,
  Kanban,
  ArrowUpRight,
} from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  apiFetch,
  createPulsePlanItem,
  deletePulsePlanItem,
  getPulseDashboard,
  savePulseNote,
  startPulseFocus,
  updatePulseFocus,
} from "@/lib/api";
import { TASK_STATUS_LABELS } from "@/lib/ui";
import { useQueryParam } from "@/lib/hooks";
import type {
  Priority,
  PulseDashboard,
  PulsePlanItem,
  PulseTimeBlock,
  TaskStatus,
} from "@/lib/types";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const BLOCKS: Array<{
  id: PulseTimeBlock;
  label: string;
  range: string;
  description: string;
}> = [
  { id: "morning", label: "Morning segment", range: "08:00 — 12:00", description: "Build momentum" },
  { id: "afternoon", label: "Afternoon segment", range: "13:00 — 17:00", description: "Deep work" },
  { id: "evening", label: "Evening wrap", range: "17:00 — 19:00", description: "Close the loop" },
];

const PRIORITY_CLASSES: Record<Priority, string> = {
  low: "border-line bg-surface-raised text-ink",
  medium: "border-info-text/35 bg-info-soft text-info-text",
  high: "border-warning-text/35 bg-warning-soft text-warning-text",
  urgent: "border-red-line bg-red-soft text-red-text",
};

const KANBAN_STATUS_STYLES: Record<TaskStatus, { badge: string; dot: string }> = {
  todo: { badge: "border-info-text/35 bg-info-soft text-info-text", dot: "bg-info-text" },
  in_progress: { badge: "border-warning-text/35 bg-warning-soft text-warning-text", dot: "bg-warning-text" },
  in_review: { badge: "border-line bg-surface-raised text-ink-muted", dot: "bg-ink-muted" },
  qa: { badge: "border-success-text/35 bg-success-soft text-success-text", dot: "bg-success-text" },
  done: { badge: "border-line bg-surface-raised text-ink-muted", dot: "bg-line-strong" },
};

function localDate(value = new Date()) {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 10);
}

function shiftDate(value: string, days: number) {
  const next = new Date(`${value}T12:00:00`);
  next.setDate(next.getDate() + days);
  return localDate(next);
}

function formatSelectedDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(`${value}T12:00:00`));
}

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatFocusTotal(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function activeBlockForNow(selectedDate: string): PulseTimeBlock | null {
  if (selectedDate !== localDate()) return null;
  const hour = new Date().getHours();
  if (hour < 13) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 20) return "evening";
  return null;
}

function apiMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.data && typeof error.data === "object") {
    const data = error.data as { detail?: string };
    return data.detail || fallback;
  }
  return fallback;
}

export default function PulsePage() {
  const [selectedDate, setSelectedDate] = useState(() => localDate());
  const linkedProject = useQueryParam("project");
  const [chosenProjectId, setSelectedProjectId] = useState<number | null | undefined>(undefined);
  // The ?project=<id> link is the starting value until a project is picked here.
  const selectedProjectId =
    chosenProjectId !== undefined
      ? chosenProjectId
      : linkedProject && !isNaN(Number(linkedProject))
        ? Number(linkedProject)
        : null;
  const [dashboard, setDashboard] = useState<PulseDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [note, setNote] = useState("");
  const [addingTo, setAddingTo] = useState<PulseTimeBlock | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getPulseDashboard(selectedDate, selectedProjectId);
      setDashboard(data);
      setNote(data.note.body || "");
      setSelectedTaskId(data.candidate_tasks[0]?.id ?? null);
    } catch (error) {
      toast.error(apiMessage(error, "Pulse could not load your execution plan."));
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedProjectId]);

  useEffect(() => {
    const refresh = window.setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => window.clearTimeout(refresh);
  }, [loadDashboard]);

  useEffect(() => {
    if (dashboard?.current_session?.status !== "active") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [dashboard?.current_session?.status]);

  const activeBlock = activeBlockForNow(selectedDate);
  const session = dashboard?.current_session ?? null;
  const elapsed = useMemo(() => {
    if (!session) return 0;
    if (session.status !== "active" || !session.running_since) return session.elapsed_seconds;
    const running = Math.max(0, Math.floor((now - new Date(session.running_since).getTime()) / 1000));
    return session.elapsed_seconds + running;
  }, [now, session]);

  const plansByBlock = useMemo(() => {
    const grouped: Record<PulseTimeBlock, PulsePlanItem[]> = {
      morning: [],
      afternoon: [],
      evening: [],
    };
    dashboard?.plan_items.forEach((item) => grouped[item.time_block].push(item));
    return grouped;
  }, [dashboard]);

  async function addToPlan() {
    if (!addingTo || !selectedTaskId || !dashboard) return;
    setSavingPlan(true);
    try {
      await createPulsePlanItem({
        task: selectedTaskId,
        date: selectedDate,
        time_block: addingTo,
        position: plansByBlock[addingTo].length,
      });
      setAddingTo(null);
      toast.success("Task added to your execution plan.");
      await loadDashboard();
    } catch (error) {
      toast.error(apiMessage(error, "The task could not be added to Pulse."));
    } finally {
      setSavingPlan(false);
    }
  }

  async function removePlanItem(item: PulsePlanItem) {
    setWorking(true);
    try {
      await deletePulsePlanItem(item.id);
      toast.success("Task removed from this day.");
      await loadDashboard();
    } catch (error) {
      toast.error(apiMessage(error, "The task could not be removed."));
    } finally {
      setWorking(false);
    }
  }

  async function completeTask(item: PulsePlanItem) {
    if (!item.can_complete_task) return;
    setWorking(true);
    try {
      await apiFetch(`/tasks/${item.task}/`, { method: "PATCH", body: { status: "done" } });
      toast.success("Task marked as done.");
      await loadDashboard();
    } catch (error) {
      toast.error(apiMessage(error, "The task could not be marked complete."));
    } finally {
      setWorking(false);
    }
  }

  async function saveNote() {
    setSavingNote(true);
    try {
      const saved = await savePulseNote(selectedDate, note);
      setNote(saved.body);
      toast.success("Private scratchpad saved.");
    } catch (error) {
      toast.error(apiMessage(error, "The private scratchpad could not be saved."));
    } finally {
      setSavingNote(false);
    }
  }

  async function controlFocus() {
    setWorking(true);
    try {
      if (!session) {
        const firstOpen = dashboard?.plan_items.find((item) => item.task_status !== "done");
        await startPulseFocus(firstOpen?.id);
        toast.success(firstOpen ? `Focus started: ${firstOpen.task_title}` : "Focus session started.");
      } else if (session.status === "active") {
        await updatePulseFocus(session.id, "pause");
        toast.success("Focus session paused.");
      } else {
        await updatePulseFocus(session.id, "resume");
        toast.success("Focus session resumed.");
      }
      await loadDashboard();
    } catch (error) {
      toast.error(apiMessage(error, "The focus session could not be updated."));
    } finally {
      setWorking(false);
    }
  }

  async function finishFocus() {
    if (!session) return;
    setWorking(true);
    try {
      await updatePulseFocus(session.id, "complete");
      toast.success("Focus session completed.");
      await loadDashboard();
    } catch (error) {
      toast.error(apiMessage(error, "The focus session could not be completed."));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-6 lg:flex-row lg:items-end">
        <div>
          <div className="type-overline mb-2 flex items-center gap-2 text-ink-muted">
            <TimerReset className="h-3.5 w-3.5" />
            Personal execution layer
          </div>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">
            {formatSelectedDate(selectedDate)}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Turn the workspace plan into a deliberately focused day.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => setSelectedDate((value) => shiftDate(value, -1))}
            className="rounded-control border border-line bg-surface p-2 text-ink-muted transition hover:border-line-strong hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <label className="relative flex items-center gap-2 rounded-control border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink cursor-pointer">
            <CalendarDays className="h-3.5 w-3.5 text-ink-muted" />
            <span className="sr-only">Execution date</span>
            <input
              aria-label="Execution date"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              className="w-[116px] bg-transparent text-xs text-ink outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setSelectedDate(localDate())}
            className={buttonVariants({ variant: "secondary" })}
          >
            Today
          </button>
          <button
            type="button"
            aria-label="Next day"
            onClick={() => setSelectedDate((value) => shiftDate(value, 1))}
            className="rounded-control border border-line bg-surface p-2 text-ink-muted transition hover:border-line-strong hover:text-ink cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {loading ? (
        <div className="type-overline flex h-72 items-center justify-center text-ink-muted">
          Loading execution plan…
        </div>
      ) : !dashboard ? (
        <div className="rounded-card border border-line bg-surface-raised p-6 text-sm text-ink-muted">
          Pulse could not load this execution day. Refresh the page to try again.
        </div>
      ) : (
        <>
          {/* Project & Kanban Scope Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-control border border-line bg-surface-raised text-ink-muted">
                <Kanban className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="type-overline text-ink-muted">
                    Project & Kanban scope
                  </span>
                  {selectedProjectId && (
                    <span className="rounded-sm border border-line bg-surface-raised px-2 py-0.5 text-caption font-bold text-ink-muted">
                      Filtered
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-ink">
                  {selectedProjectId && dashboard?.available_projects
                    ? dashboard.available_projects.find((p) => p.id === selectedProjectId)?.name || "Selected project"
                    : "All workspace projects (global view)"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <select
                  aria-label="Filter Pulse by project"
                  value={selectedProjectId || ""}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    setSelectedProjectId(val);
                    if (typeof window !== "undefined") {
                      const url = new URL(window.location.href);
                      if (val) url.searchParams.set("project", String(val));
                      else url.searchParams.delete("project");
                      window.history.replaceState(null, "", url.toString());
                    }
                  }}
                  className={cn(fieldClasses, "w-auto")}
                >
                  <option value="">All projects (workspace)</option>
                  {dashboard?.available_projects?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedProjectId && (
                <>
                  <Link
                    href={`/projects/${selectedProjectId}`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                    title="Jump directly to this project's 5-stage Kanban board"
                  >
                    <Kanban className="h-3.5 w-3.5 text-ink-muted" />
                    <span>Open Kanban board</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProjectId(null);
                      if (typeof window !== "undefined") {
                        const url = new URL(window.location.href);
                        url.searchParams.delete("project");
                        window.history.replaceState(null, "", url.toString());
                      }
                    }}
                    className="rounded-control border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink transition cursor-pointer"
                    title="Reset to all projects"
                  >
                    Clear filter
                  </button>
                </>
              )}
            </div>
          </div>

          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center justify-between"><span className="type-overline text-ink-muted">Execution plan</span><SquareCheckBig className="h-4 w-4 text-ink-muted" /></div>
              <p className="type-numeric mt-2 text-ink">{dashboard.summary.completed}/{dashboard.summary.planned}</p>
              <p className="mt-1 text-caption font-medium text-ink-muted">{dashboard.summary.completion_percentage}% of planned tasks complete</p>
            </div>
            <div className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center justify-between"><span className="type-overline text-ink-muted">Focus time</span><Clock3 className="h-4 w-4 text-success-text" /></div>
              <p className="type-numeric mt-2 text-ink">{formatFocusTotal(dashboard.summary.focused_seconds)}</p>
              <p className="mt-1 text-caption font-medium text-ink-muted">Tracked in completed and active sessions</p>
            </div>
            <div className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center justify-between"><span className="type-overline text-ink-muted">Ready to plan</span><Plus className="h-4 w-4 text-warning-text" /></div>
              <p className="type-numeric mt-2 text-ink">{dashboard.candidate_tasks.length}</p>
              <p className="mt-1 text-caption font-medium text-ink-muted">Visible open tasks that fit this day</p>
            </div>
          </section>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <section className="space-y-7">
              {BLOCKS.map((block) => {
                const items = plansByBlock[block.id];
                const isActive = activeBlock === block.id;
                return (
                  <section key={block.id} className="space-y-3">
                    <div className="flex items-end justify-between gap-4 border-b border-line pb-3">
                      <div className="flex items-center gap-3">
                        <span className={`flex h-7 w-7 items-center justify-center rounded-control border text-caption font-bold ${isActive ? "border-red-text bg-red text-on-red" : "border-line bg-surface-raised text-ink-muted"}`}>
                          {block.id.slice(0, 1).toUpperCase()}
                        </span>
                        <div>
                          <h2 className={`text-lg font-bold ${isActive ? "text-ink" : "text-ink-muted"}`}>{block.label}</h2>
                          <p className="mt-0.5 text-caption text-ink-muted">{block.range} · {block.description}</p>
                        </div>
                      </div>
                      <span className="text-caption font-bold text-ink-muted">{items.filter((item) => item.task_status === "done").length}/{items.length} done</span>
                    </div>

                    <div className="space-y-2">
                      {items.map((item) => {
                        const complete = item.task_status === "done";
                        const inFocus = session?.plan_item === item.id;
                        const statusStyle = KANBAN_STATUS_STYLES[item.task_status] || {
                          badge: "border-line bg-surface-raised text-ink-muted",
                          dot: "bg-line-strong",
                        };

                        return (
                          <div key={item.id} className={`group flex items-center gap-3 rounded-control border p-3 transition ${inFocus ? "border-red-line bg-red-soft" : "border-line bg-surface hover:border-line-strong"}`}>
                            <button
                              type="button"
                              aria-label={complete ? `${item.task_title} is complete` : `Mark ${item.task_title} complete`}
                              disabled={complete || !item.can_complete_task || working}
                              onClick={() => void completeTask(item)}
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border transition cursor-pointer ${complete ? "border-success-text bg-success-text text-bg" : item.can_complete_task ? "border-line-strong text-transparent hover:border-line-strong hover:bg-red-soft" : "cursor-not-allowed border-line text-transparent"}`}
                            >
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  href={`/projects/${item.project_id}?task=${item.task}`}
                                  className={`truncate text-xs font-bold transition hover:text-ink ${complete ? "text-ink-muted line-through" : "text-ink"}`}
                                  title="View on Kanban board"
                                >
                                  {item.task_title}
                                </Link>
                                {inFocus && <span className="rounded-sm border border-line bg-surface-raised px-2 py-0.5 text-caption font-bold text-ink-muted">In focus</span>}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-caption font-medium text-ink-muted">
                                <span className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-caption font-bold ${statusStyle.badge}`}>
                                  <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot}`} />
                                  {TASK_STATUS_LABELS[item.task_status] || item.task_status}
                                </span>
                                <Link href={`/projects/${item.project_id}`} className="hover:text-ink transition underline-offset-2 hover:underline">
                                  {item.project_name}
                                </Link>
                                <span>·</span>
                                <span>{item.task_type}</span>
                                {item.due_date && <><span>·</span><span>Due {item.due_date}</span></>}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <Link
                                href={`/projects/${item.project_id}?task=${item.task}`}
                                className={buttonVariants({ variant: "secondary", size: "sm", className: "hidden sm:inline-flex" })}
                                title={`Open #${item.task} directly on ${item.project_name} Kanban board`}
                              >
                                <Kanban className="h-3.5 w-3.5 text-ink-muted" />
                                <span>Kanban</span>
                                <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" />
                              </Link>
                              <span className={`hidden rounded-sm border px-2 py-0.5 text-caption font-bold md:inline-flex ${PRIORITY_CLASSES[item.task_priority]}`}>{item.task_priority}</span>
                              <button type="button" aria-label={`Remove ${item.task_title} from the day`} disabled={working} onClick={() => void removePlanItem(item)} className="rounded-control p-1.5 text-ink-muted hover:bg-red-soft hover:text-ink opacity-0 transition group-hover:opacity-100 focus:opacity-100 cursor-pointer">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {items.length === 0 && <p className="rounded-control border border-dashed border-line bg-surface px-3 py-4 text-center text-caption text-ink-muted">No tasks in this segment yet.</p>}
                      <button type="button" onClick={() => setAddingTo(block.id)} className={buttonVariants({ variant: "outline", size: "sm", className: "w-full" })}>
                        <Plus className="h-3.5 w-3.5" /> Add task to {block.id}
                      </button>
                    </div>
                  </section>
                );
              })}

              {addingTo && (
                <div className="rounded-card border border-line bg-surface p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-ink">Plan a visible task</h3>
                      <p className="mt-1 text-xs text-ink-muted">Add it to the {addingTo} segment for {formatSelectedDate(selectedDate)}.</p>
                    </div>
                    <button type="button" onClick={() => setAddingTo(null)} className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer">Cancel</button>
                  </div>
                  {dashboard.candidate_tasks.length ? (
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                      <select
                        aria-label="Task to add to Pulse"
                        value={selectedTaskId ?? ""}
                        onChange={(event) => setSelectedTaskId(Number(event.target.value))}
                        className={cn(fieldClasses, "min-w-0 flex-1")}
                      >
                        <option value="" disabled>Select a task</option>
                        {dashboard.candidate_tasks.map((task) => (
                          <option key={task.id} value={task.id}>
                            {task.title} · [{TASK_STATUS_LABELS[task.status] || task.status}] · {task.project_name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedTaskId || savingPlan}
                        onClick={() => void addToPlan()}
                        className={buttonVariants({ className: "disabled:cursor-not-allowed" })}
                      >
                        {savingPlan ? "Adding…" : "Add to plan"}
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-col gap-2 rounded-control border border-dashed border-line p-4 text-xs text-ink-muted">
                      <p>No open, visible tasks are ready to add.</p>
                      {selectedProjectId && (
                        <Link
                          href={`/projects/${selectedProjectId}`}
                          className="inline-flex items-center gap-1 font-bold text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink"
                        >
                          <Kanban className="h-3.5 w-3.5" /> Go create or assign tickets on the Kanban board
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
              <section className={`overflow-hidden rounded-card border p-5 ${session ? "border-red-line bg-surface" : "border-line bg-surface"}`}>
                <div className="flex items-center justify-between"><span className="type-overline text-ink-muted">Focus session</span><span className={`flex h-2 w-2 rounded-full ${session?.status === "active" ? "bg-success-text animate-pulse" : "bg-line-strong"}`} /></div>
                <p className="type-numeric mt-5 text-ink tabular-nums">{formatDuration(elapsed)}</p>
                <div className="mt-3 min-h-10">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-ink truncate">{session?.task_title || "Ready when you are"}</p>
                    {session?.task_id && session?.project_id && (
                      <Link
                        href={`/projects/${session.project_id}?task=${session.task_id}`}
                        className="shrink-0 inline-flex items-center gap-1 rounded-sm border border-line bg-surface-raised px-2 py-0.5 text-caption font-semibold text-ink hover:text-ink transition"
                        title="Open task in Kanban board"
                      >
                        <Kanban className="h-3.5 w-3.5 text-ink-muted" />
                        <span>Kanban</span>
                      </Link>
                    )}
                  </div>
                  <p className="mt-0.5 text-caption text-ink-muted">{session?.project_name || "Start with the next task in your execution plan."}</p>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button type="button" disabled={working} onClick={() => void controlFocus()} className={buttonVariants({ className: "disabled:cursor-not-allowed" })}>
                    {session?.status === "active" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {session?.status === "active" ? "Pause" : session ? "Resume" : "Start"}
                  </button>
                  <button type="button" disabled={!session || working} onClick={() => void finishFocus()} className={buttonVariants({ variant: "secondary", className: "disabled:cursor-not-allowed" })}><CheckCircle2 className="h-3.5 w-3.5" /> Finish</button>
                </div>
              </section>

              <section className="rounded-card border border-line bg-surface p-5">
                <div className="flex items-center justify-between"><div className="flex items-center gap-2"><LockKeyhole className="h-3.5 w-3.5 text-ink-muted" /><h2 className="text-caption font-bold text-ink">Private scratchpad</h2></div><span className="text-caption font-semibold text-ink-muted">Only you</span></div>
                <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={7} placeholder="Capture decisions, distractions, or the next step…" className={cn(fieldClasses, "h-auto py-2 mt-3 resize-none")} />
                <button type="button" disabled={savingNote} onClick={() => void saveNote()} className={buttonVariants({ variant: "secondary", className: "mt-3 w-full" })}><Save className="h-3.5 w-3.5" />{savingNote ? "Saving…" : "Save scratchpad"}</button>
              </section>

              <section className="rounded-card border border-line bg-surface p-5">
                <div className="flex items-center justify-between"><h2 className="text-caption font-bold text-ink">Seven-day follow-through</h2><span className="text-caption font-bold text-success-text">{dashboard.summary.completion_percentage}% today</span></div>
                <div className="mt-5 flex h-20 items-end justify-between gap-1.5">
                  {dashboard.weekly_progress.map((day) => {
                    const percentage = day.total ? Math.max(12, Math.round((day.completed / day.total) * 100)) : 6;
                    const shortDay = new Intl.DateTimeFormat(undefined, { weekday: "narrow" }).format(new Date(`${day.date}T12:00:00`));
                    return <div key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1.5"><span className="w-full rounded-t-sm bg-red-hover transition-all" style={{ height: `${percentage}%` }} title={`${day.completed} of ${day.total} completed`} /><span className="text-caption font-bold text-ink-muted">{shortDay}</span></div>;
                  })}
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
