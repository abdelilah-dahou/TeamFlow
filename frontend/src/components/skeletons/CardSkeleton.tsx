import { Bone } from "./Bone";

export function CardSkeleton() {
  return (
    <div className="space-y-3 rounded-card border border-line bg-surface p-5">
      <Bone className="h-5 w-3/5" />
      <Bone className="h-3.5 w-full" />
      <Bone className="h-3.5 w-4/5" />
      <Bone className="mt-6 h-2 w-full" />
    </div>
  );
}

export function StatSkeleton() {
  return (
    <div className="space-y-2 rounded-card border border-line bg-surface p-4">
      <Bone className="h-3.5 w-20" />
      <Bone className="h-8 w-12" />
    </div>
  );
}
