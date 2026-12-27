export function KanbanSkeleton() {
  const columns = ["To do", "In progress", "In review", "QA", "Done"];

  return (
    <div className="space-y-6 animate-pulse">
      {/* Top Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-5">
        <div className="space-y-2">
          <div className="h-4 w-32 bg-surface-raised rounded-sm"></div>
          <div className="h-7 w-64 bg-surface-raised rounded-sm"></div>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-9 w-28 bg-surface-raised rounded-control"></div>
          <div className="h-9 w-32 bg-surface-raised rounded-control"></div>
        </div>
      </div>

      {/* 5-Column Kanban Board Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {columns.map((col, idx) => (
          <div
            key={idx}
            className="flex flex-col rounded-control border border-line bg-surface-raised p-3 space-y-3 min-h-[480px]"
          >
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <div className="h-4 w-20 bg-surface-raised rounded-sm"></div>
              <div className="h-4 w-6 bg-surface-raised rounded-full"></div>
            </div>
            {/* Card skeletons in column */}
            <div className="space-y-3">
              <div className="rounded-control border border-line bg-surface p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-3 w-16 bg-surface-raised rounded-sm"></div>
                  <div className="h-4 w-12 bg-surface-raised rounded-sm"></div>
                </div>
                <div className="h-4 w-full bg-surface-raised rounded-sm"></div>
                <div className="h-3 w-3/4 bg-surface-raised rounded-sm"></div>
                <div className="flex items-center justify-between pt-2">
                  <div className="h-5 w-5 bg-surface-raised rounded-full"></div>
                  <div className="h-3 w-12 bg-surface-raised rounded-sm"></div>
                </div>
              </div>

              {idx < 3 && (
                <div className="rounded-control border border-line bg-surface p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="h-3 w-14 bg-surface-raised rounded-sm"></div>
                    <div className="h-4 w-10 bg-surface-raised rounded-sm"></div>
                  </div>
                  <div className="h-4 w-4/5 bg-surface-raised rounded-sm"></div>
                  <div className="flex items-center justify-between pt-2">
                    <div className="h-5 w-5 bg-surface-raised rounded-full"></div>
                    <div className="h-3 w-16 bg-surface-raised rounded-sm"></div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
