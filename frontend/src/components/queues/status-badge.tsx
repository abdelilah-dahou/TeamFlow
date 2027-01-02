import type { DLQStatus } from "@/lib/types";
import { StatusDot } from "@/lib/ui";

const STATUS: Record<DLQStatus, { label: string; dot: string }> = {
  pending: { label: "Pending", dot: "bg-red" },
  replayed: { label: "Replayed", dot: "bg-success-text" },
  resolved: { label: "Resolved", dot: "bg-success-text" },
  purged: { label: "Purged", dot: "bg-line-strong" },
};

export function StatusBadge({ status }: { status: DLQStatus }) {
  return <StatusDot dot={STATUS[status].dot}>{STATUS[status].label}</StatusDot>;
}
