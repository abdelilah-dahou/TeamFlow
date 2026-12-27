import { CardSkeleton } from "@/components/skeletons/CardSkeleton";

export default function ProjectsLoading() {
  return (
    <div className="space-y-8 max-w-7xl mx-auto animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div className="space-y-2">
          <div className="h-8 w-56 bg-surface-raised rounded-sm"></div>
          <div className="h-4 w-80 bg-surface-raised rounded-sm"></div>
        </div>
        <div className="h-10 w-36 bg-surface-raised rounded-control"></div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
