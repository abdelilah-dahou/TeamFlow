import type { PulseTimeBlock } from "@/lib/types";

export const BLOCKS: { id: PulseTimeBlock; label: string }[] = [
  { id: "morning", label: "Morning" },
  { id: "afternoon", label: "Afternoon" },
  { id: "evening", label: "Evening" },
];

const atNoon = (value: string): Date => new Date(`${value}T12:00:00`);

export function localDate(value = new Date()): string {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 10);
}

export function shiftDate(value: string, days: number): string {
  const next = atNoon(value);
  next.setDate(next.getDate() + days);
  return localDate(next);
}

/** "Saturday 2 January" */
export function dayName(value: string): string {
  return atNoon(value).toLocaleDateString("en-GB", { weekday: "long", month: "long", day: "numeric" });
}

/** "Sat" */
export function weekday(value: string): string {
  return atNoon(value).toLocaleDateString("en-GB", { weekday: "short" });
}

/** A running clock: "04:05", or "1:04:05" after the first hour. */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return hours ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}

/** Time that was worked: "2 h 5 min". */
export function formatFocusTotal(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}

export function activeBlockForNow(selectedDate: string): PulseTimeBlock | null {
  if (selectedDate !== localDate()) return null;
  const hour = new Date().getHours();
  if (hour < 13) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 20) return "evening";
  return null;
}
