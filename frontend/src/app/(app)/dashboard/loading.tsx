import { Bone, HeaderSkeleton, PageSkeleton } from "@/components/skeletons/Bone";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";

export default function DashboardLoading() {
  return (
    <PageSkeleton>
      <HeaderSkeleton />
      <div className="mb-4 rounded-card border border-line bg-surface p-6">
        <Bone className="h-5 w-48" />
        <Bone className="mt-8 h-8 w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <TableSkeleton rows={4} />
        <TableSkeleton rows={4} />
      </div>
    </PageSkeleton>
  );
}
