import { BrandMark } from "@/components/Wordmark";

/** The whole screen while TeamFlow finds out who somebody is. */
export function Waiting({ text }: { text: string }) {
  return (
    <div role="status" className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-bg text-sm text-ink-muted">
      <BrandMark className="h-5 w-5 animate-pulse" />
      <p>{text}</p>
    </div>
  );
}
