export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-control border border-line bg-surface overflow-hidden animate-pulse">
      {/* Table Header */}
      <div className="flex items-center justify-between border-b border-line bg-surface px-6 py-4">
        <div className="h-4 w-32 bg-surface-raised rounded-sm"></div>
        <div className="h-4 w-20 bg-surface-raised rounded-sm"></div>
      </div>
      {/* Table Rows */}
      <div className="divide-y divide-line">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-control bg-surface-raised"></div>
              <div className="space-y-1.5">
                <div className="h-4 w-40 bg-surface-raised rounded-sm"></div>
                <div className="h-3 w-28 bg-surface-raised rounded-sm"></div>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="h-5 w-16 bg-surface-raised rounded-full"></div>
              <div className="h-4 w-24 bg-surface-raised rounded-sm"></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
