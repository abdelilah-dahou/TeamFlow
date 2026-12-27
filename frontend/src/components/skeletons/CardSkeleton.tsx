export function CardSkeleton() {
  return (
    <div className="rounded-control border border-line bg-surface p-5 space-y-4 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-4 w-28 bg-surface-raised rounded-sm"></div>
        <div className="h-5 w-16 bg-surface-raised rounded-full"></div>
      </div>
      <div className="h-6 w-3/4 bg-surface-raised rounded-sm"></div>
      <div className="space-y-2">
        <div className="h-3 w-full bg-surface-raised rounded-sm"></div>
        <div className="h-3 w-4/5 bg-surface-raised rounded-sm"></div>
      </div>
      <div className="flex items-center justify-between pt-2 border-t border-line">
        <div className="h-4 w-20 bg-surface-raised rounded-sm"></div>
        <div className="h-6 w-6 bg-surface-raised rounded-full"></div>
      </div>
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div className="rounded-control border border-line bg-surface p-5 space-y-2 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-3.5 w-24 bg-surface-raised rounded-sm"></div>
        <div className="h-4 w-4 bg-surface-raised rounded-sm"></div>
      </div>
      <div className="h-8 w-16 bg-surface-raised rounded-sm mt-1"></div>
      <div className="h-3 w-32 bg-surface-raised rounded-sm"></div>
    </div>
  );
}
