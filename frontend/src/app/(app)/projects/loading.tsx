import { HeaderSkeleton, PageSkeleton } from "@/components/skeletons/Bone";
import { CardSkeleton } from "@/components/skeletons/CardSkeleton";

export default function ProjectsLoading() {
  return (
    <PageSkeleton>
      <HeaderSkeleton />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, card) => (
          <CardSkeleton key={card} />
        ))}
      </div>
    </PageSkeleton>
  );
}
