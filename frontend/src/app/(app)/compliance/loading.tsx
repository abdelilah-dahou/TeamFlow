import { HeaderSkeleton, PageSkeleton } from "@/components/skeletons/Bone";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";

export default function ComplianceLoading() {
  return (
    <PageSkeleton>
      <HeaderSkeleton />
      <TableSkeleton rows={3} />
    </PageSkeleton>
  );
}
