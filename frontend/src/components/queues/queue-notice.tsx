import type { LucideIcon } from "lucide-react";

interface QueueNoticeProps {
  icon: LucideIcon;
  title: string;
  text: string;
  /** Announces the notice to screen readers when something went wrong. */
  alert?: boolean;
  children?: React.ReactNode;
}

export function QueueNotice({ icon: Icon, title, text, alert, children }: QueueNoticeProps) {
  return (
    <div
      role={alert ? "alert" : undefined}
      className="rounded-control border border-line bg-surface px-4 py-12 text-center"
    >
      <Icon className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
      <h2 className="mt-3 text-sm font-bold text-ink">{title}</h2>
      <p className="mx-auto mt-1 max-w-sm text-xs text-ink-muted">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
