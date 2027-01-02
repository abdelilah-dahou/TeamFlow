import { STAGES } from "@/lib/ui";
import { Bone, HeaderSkeleton, PageSkeleton } from "./Bone";

export function KanbanSkeleton() {
  return (
    <PageSkeleton>
      <HeaderSkeleton />
      <div className="flex gap-3 overflow-hidden">
        {STAGES.map(({ value, label }, index) => (
          <div key={value} className="w-[82vw] shrink-0 space-y-2 sm:w-64 xl:w-auto xl:flex-1">
            <div className="h-10 pt-2 text-xs font-semibold text-ink-muted">{label}</div>
            {Array.from({ length: Math.max(1, 3 - index) }, (_, card) => (
              <div key={card} className="space-y-3 rounded-card border border-line bg-surface p-3">
                <Bone className="h-4 w-full" />
                <Bone className="h-4 w-3/5" />
                <Bone className="h-3 w-2/5" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </PageSkeleton>
  );
}
