import { HeaderSkeleton, PageSkeleton } from "@/components/skeletons/Bone";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";

export default function TeamLoading() {
  return (
    <PageSkeleton>
      <HeaderSkeleton />
      <TableSkeleton rows={7} />
    </PageSkeleton>
  );
}
