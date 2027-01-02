import { HeaderSkeleton, PageSkeleton } from "@/components/skeletons/Bone";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";

export default function DeploymentsLoading() {
  return (
    <PageSkeleton>
      <HeaderSkeleton />
      <TableSkeleton rows={6} />
    </PageSkeleton>
  );
}
