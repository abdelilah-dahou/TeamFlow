import { cn } from "@/lib/utils";

/** A grey place where something is about to be. */
export function Bone({ className }: { className?: string }) {
  return <span className={cn("block rounded-sm bg-surface-raised", className)} />;
}

/** The place of a page title and the line under it. */
export function HeaderSkeleton() {
  return (
    <div className="mb-6 space-y-2">
      <Bone className="h-8 w-56" />
      <Bone className="h-4 w-full max-w-sm" />
    </div>
  );
}

/** A page that is still loading. Screen readers hear it once; the grey shapes are only for the eye. */
export function PageSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">Loading…</span>
      <div className="animate-pulse" aria-hidden="true">
        {children}
      </div>
    </div>
  );
}
