import { cn } from "@/lib/utils";

/** The shade, and a mark that grows with it: colour is never the only sign. */
const LEVELS = [
  { square: "border-line bg-surface-raised", mark: "" },
  { square: "border-activity-2 bg-activity-1", mark: "h-1/4 w-1/4" },
  { square: "border-activity-3 bg-activity-2", mark: "h-2/5 w-2/5" },
  { square: "border-activity-4 bg-activity-3", mark: "h-3/5 w-3/5" },
  { square: "border-activity-4 bg-activity-4", mark: "h-full w-full" },
];

const AMOUNTS = ["0", "1–2", "3–5", "6–9", "10+"];

export function ActivitySquare({ level, className }: { level: number; className?: string }) {
  const { square, mark } = LEVELS[level];
  return (
    <span aria-hidden="true" className={cn("grid size-3 place-items-center rounded-xs border", square, className)}>
      <span className={cn("rounded-xs bg-activity-4 forced-colors:bg-[CanvasText]", mark)} />
    </span>
  );
}

export function ActivityLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
      <span>Contributions in a day</span>
      <ul className="flex flex-wrap items-center gap-3">
        {AMOUNTS.map((amount, level) => (
          <li key={amount} className="flex items-center gap-1 tabular-nums">
            <ActivitySquare level={level} />
            {amount}
          </li>
        ))}
      </ul>
    </div>
  );
}
