import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { textareaClasses } from "@/components/ui/input";
import type { PulseWeeklyProgress } from "@/lib/types";
import { weekday } from "./format";

interface DayNotesProps {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  isSaving: boolean;
}

/** A page for yourself, one for each day. */
export function DayNotes({ value, onChange, onSave, isSaving }: DayNotesProps) {
  return (
    <Panel
      title="Notes"
      aside={
        <span className="flex items-center gap-1.5 text-caption text-ink-muted">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Only you see them
        </span>
      }
    >
      <textarea
        aria-label="Notes of this day"
        rows={6}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="What you decided, what stopped you, what comes next"
        className={textareaClasses}
      />
      <Button variant="secondary" className="mt-3" isLoading={isSaving} onClick={onSave}>
        Save notes
      </Button>
    </Panel>
  );
}

/** How much of each day's plan got done, over the last seven days. */
export function WeekProgress({ days }: { days: PulseWeeklyProgress[] }) {
  return (
    <Panel title="Last seven days" description="Tickets done, of those you planned">
      <ol className="flex justify-between gap-1.5">
        {days.map((day) => (
          <li key={day.date} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-caption text-ink-muted">
            <span className="tabular-nums text-ink">{day.total ? `${day.completed}/${day.total}` : "–"}</span>
            <span className="flex h-16 w-full max-w-6 items-end overflow-hidden rounded-xs bg-surface-sunken" aria-hidden="true">
              <span className="w-full bg-ink" style={{ height: `${day.total ? (day.completed / day.total) * 100 : 0}%` }} />
            </span>
            <span>{weekday(day.date)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
