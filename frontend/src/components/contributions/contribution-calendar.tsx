"use client";

import { useEffect, useRef, useState } from "react";
import type { ContributionDay } from "@/lib/contributions";
import { addDays, dayAfterKey, earlier, longDate, monthLabels, today, weeksOf } from "@/lib/calendar-days";
import { cn } from "@/lib/utils";
import { ActivityLegend, ActivitySquare } from "./activity-square";
import { contributions } from "./kinds";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** Large enough for a finger on a phone. */
const CELL = "size-5 shrink-0 sm:size-3.5";
const ROW = "flex gap-1 sm:gap-0.5";
const CORNER = "sticky left-0 z-10 w-9 shrink-0 bg-surface text-caption leading-none text-ink-muted";

interface ContributionCalendarProps {
  label: string;
  from: string;
  to: string;
  days: ContributionDay[];
  /** The day the list shows. */
  selected?: string | null;
  /** Without it the days only tell their number. */
  onSelect?: (day: string) => void;
}

const dayOf = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>("[data-day]")?.dataset.day;

/** A year of days, one column for each week. Arrow keys walk through it; only one day is a tab stop. */
export function ContributionCalendar({ label, from, to, days, selected = null, onSelect }: ContributionCalendarProps) {
  const range = { from, to };
  const latest = earlier(to, today());
  const inRange = (day: string | null) => day !== null && day >= from && day <= to;
  const [walked, setWalked] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const tabStop = [walked, selected, latest].find(inRange) ?? from;
  const scroller = useRef<HTMLDivElement>(null);
  const byDay = new Map(days.map((day) => [day.date, day]));
  const weeks = weeksOf(from, to);
  const described = pointed ?? walked;

  // A narrow screen opens on the newest weeks.
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>(`[data-day="${latest}"]`);
    if (box && cell) box.scrollLeft = cell.offsetLeft + cell.offsetWidth * 2 - box.clientWidth;
  }, [from, latest]);

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const day = dayOf(event.target);
    if (!day || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect?.(day);
      return;
    }
    const next = dayAfterKey(event.key, day, range);
    if (!next) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  }

  const cell = (day: string) => {
    if (!inRange(day)) return <span key={day} aria-hidden="true" className={CELL} />;
    const { count, level } = byDay.get(day) ?? { count: 0, level: 0 };
    return (
      <div
        key={day}
        role="gridcell"
        data-day={day}
        tabIndex={day === tabStop ? 0 : -1}
        aria-label={`${contributions(count)} on ${longDate(day)}`}
        aria-selected={onSelect ? day === selected : undefined}
        className={cn(
          CELL,
          "rounded-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus",
          onSelect && "cursor-pointer",
          day === selected && "outline-2 outline-offset-1 outline-ink"
        )}
      >
        <ActivitySquare level={level} className="size-full" />
      </div>
    );
  };

  return (
    <section aria-label={label} className="space-y-3 rounded-card border border-line bg-surface p-4 sm:p-5">
      <div ref={scroller} className="relative overflow-x-auto pb-2">
        <div
          role="grid"
          aria-label={label}
          aria-readonly="true"
          className="w-max space-y-1 p-0.5 sm:space-y-0.5"
          onKeyDown={onKeyDown}
          onClick={(event) => {
            const day = dayOf(event.target);
            if (day) onSelect?.(day);
          }}
          onFocus={(event) => setWalked(dayOf(event.target) ?? null)}
          onMouseOver={(event) => setPointed(dayOf(event.target) ?? null)}
          onMouseLeave={() => setPointed(null)}
        >
          <div aria-hidden="true" className={cn(ROW, "h-4 text-caption text-ink-muted")}>
            <span className={CORNER} />
            {monthLabels(weeks).map((month, i) => (
              <span key={weeks[i]} className="w-5 shrink-0 whitespace-nowrap sm:w-3.5">
                {month}
              </span>
            ))}
          </div>
          {WEEKDAYS.map((name, i) => (
            <div key={name} role="row" className={cn(ROW, "items-center")}>
              <span role="rowheader" aria-label={name} className={cn(CORNER, "self-stretch content-center")}>
                {i % 2 === 0 && i < 5 ? name.slice(0, 3) : ""}
              </span>
              {weeks.map((monday) => cell(addDays(monday, i)))}
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* For the eye only: a screen reader hears the same from the day itself. */}
        <p aria-hidden="true" className="min-h-4 text-caption text-ink-muted">
          {described && inRange(described)
            ? `${contributions(byDay.get(described)?.count ?? 0)} on ${longDate(described)}`
            : "Point at a day to see its number."}
        </p>
        <ActivityLegend />
      </div>
    </section>
  );
}
