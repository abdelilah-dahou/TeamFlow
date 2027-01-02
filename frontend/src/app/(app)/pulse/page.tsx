"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AddTicketDialog } from "@/components/pulse/add-ticket-dialog";
import { DayNotes, WeekProgress } from "@/components/pulse/day-notes";
import { DayPicker } from "@/components/pulse/day-picker";
import { DayPlan } from "@/components/pulse/day-plan";
import { FocusClock } from "@/components/pulse/focus-clock";
import { activeBlockForNow, dayName, localDate } from "@/components/pulse/format";
import { PageSkeleton, HeaderSkeleton } from "@/components/skeletons/Bone";
import { CardSkeleton } from "@/components/skeletons/CardSkeleton";
import { buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Select } from "@/components/ui/select";
import {
  apiErrorDetail,
  apiFetch,
  createPulsePlanItem,
  deletePulsePlanItem,
  getPulseDashboard,
  savePulseNote,
  startPulseFocus,
  updatePulseFocus,
} from "@/lib/api";
import { useQueryParam } from "@/lib/hooks";
import type { PulseDashboard, PulsePlanItem, PulseTimeBlock } from "@/lib/types";
import { cn } from "@/lib/utils";

function projectFromLink(value: string | null): number | null {
  return value && !isNaN(Number(value)) ? Number(value) : null;
}

export default function PulsePage() {
  const [selectedDate, setSelectedDate] = useState(() => localDate());
  const linkedProject = useQueryParam("project");
  const [chosenProjectId, setSelectedProjectId] = useState<number | null | undefined>(undefined);
  // The ?project=<id> link is the starting value until a project is picked here.
  const selectedProjectId = chosenProjectId !== undefined ? chosenProjectId : projectFromLink(linkedProject);
  const [dashboard, setDashboard] = useState<PulseDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [note, setNote] = useState("");
  const [addingTo, setAddingTo] = useState<PulseTimeBlock | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getPulseDashboard(selectedDate, selectedProjectId);
      setDashboard(data);
      setNote(data.note.body || "");
    } catch (error) {
      toast.error(apiErrorDetail(error, "Your day could not be loaded."));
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

  async function addToPlan(taskId: number) {
    if (!addingTo || !dashboard) return;
    setSavingPlan(true);
    try {
      await createPulsePlanItem({
        task: taskId,
        date: selectedDate,
        time_block: addingTo,
        position: plansByBlock[addingTo].length,
      });
      setAddingTo(null);
      toast.success(`Planned for the ${addingTo}`);
      await loadDashboard();
    } catch (error) {
      toast.error(apiErrorDetail(error, "The ticket could not be planned."));
    } finally {
      setSavingPlan(false);
    }
  }

  async function removePlanItem(item: PulsePlanItem) {
    setWorking(true);
    try {
      await deletePulsePlanItem(item.id);
      toast.success("Taken out of the day");
      await loadDashboard();
    } catch (error) {
      toast.error(apiErrorDetail(error, "The ticket could not be taken out."));
    } finally {
      setWorking(false);
    }
  }

  async function completeTask(item: PulsePlanItem) {
    if (!item.can_complete_task) return;
    setWorking(true);
    try {
      await apiFetch(`/tasks/${item.task}/`, { method: "PATCH", body: { status: "done" } });
      toast.success("Done");
      await loadDashboard();
    } catch (error) {
      toast.error(apiErrorDetail(error, "The ticket could not be marked as done."));
    } finally {
      setWorking(false);
    }
  }

  async function saveNote() {
    setSavingNote(true);
    try {
      const saved = await savePulseNote(selectedDate, note);
      setNote(saved.body);
      toast.success("Notes saved");
    } catch (error) {
      toast.error(apiErrorDetail(error, "The notes could not be saved."));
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
        toast.success(firstOpen ? `The clock runs for: ${firstOpen.task_title}` : "The clock is running");
      } else if (session.status === "active") {
        await updatePulseFocus(session.id, "pause");
        toast.success("Paused");
      } else {
        await updatePulseFocus(session.id, "resume");
        toast.success("The clock is running again");
      }
      await loadDashboard();
    } catch (error) {
      toast.error(apiErrorDetail(error, "The clock did not change."));
    } finally {
      setWorking(false);
    }
  }

  async function finishFocus() {
    if (!session) return;
    setWorking(true);
    try {
      await updatePulseFocus(session.id, "complete");
      toast.success("Finished. The time is in your day.");
      await loadDashboard();
    } catch (error) {
      toast.error(apiErrorDetail(error, "The clock did not stop."));
    } finally {
      setWorking(false);
    }
  }

  function chooseProject(id: number | null) {
    setSelectedProjectId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("project", String(id));
    else url.searchParams.delete("project");
    window.history.replaceState(null, "", url.toString());
  }

  const header = (
    <PageHeader
      title={dayName(selectedDate)}
      description="Your own plan for the day: what you do, and when."
      actions={<DayPicker value={selectedDate} onChange={setSelectedDate} />}
    />
  );
  if (!dashboard) {
    if (!loading) return <>{header}<LoadError what="Your day" onRetry={() => void loadDashboard()} /></>;
    return (
      <PageSkeleton>
        <HeaderSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </PageSkeleton>
    );
  }

  return (
    <>
      {header}
      <div className={cn("transition-opacity", loading && "opacity-60")} aria-busy={loading}>
        <FocusClock day={dashboard} elapsed={elapsed} isBusy={working} onControl={() => void controlFocus()} onFinish={() => void finishFocus()} />
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter Pulse by project"
                boxClassName="min-w-0 flex-1 sm:w-64 sm:flex-none"
                value={selectedProjectId || ""}
                onChange={(e) => chooseProject(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">All projects</option>
                {dashboard.available_projects?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              {selectedProjectId && (
                <Link href={`/projects/${selectedProjectId}`} className={buttonVariants({ variant: "ghost" })}>
                  Open its board
                </Link>
              )}
            </div>
            <DayPlan
              plans={plansByBlock}
              now={activeBlockForNow(selectedDate)}
              inFocus={session?.plan_item}
              isBusy={working}
              onAdd={setAddingTo}
              onComplete={(item) => void completeTask(item)}
              onRemove={(item) => void removePlanItem(item)}
            />
          </div>
          <aside className="space-y-4">
            <DayNotes value={note} onChange={setNote} onSave={() => void saveNote()} isSaving={savingNote} />
            <WeekProgress days={dashboard.weekly_progress} />
          </aside>
        </div>
      </div>
      {addingTo && (
        <AddTicketDialog
          block={addingTo}
          tickets={dashboard.candidate_tasks}
          projectId={selectedProjectId}
          isSaving={savingPlan}
          onAdd={(taskId) => void addToPlan(taskId)}
          onClose={() => setAddingTo(null)}
        />
      )}
    </>
  );
}
