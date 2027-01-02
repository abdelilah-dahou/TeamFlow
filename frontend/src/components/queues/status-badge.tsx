import { Badge } from "@/components/ui/badge";
import type { DLQStatus } from "@/lib/types";

const STATUS = {
  pending: { label: "Pending", variant: "warning" },
  replayed: { label: "Replayed", variant: "success" },
  resolved: { label: "Resolved", variant: "success" },
  purged: { label: "Purged", variant: "default" },
} as const;

export function StatusBadge({ status }: { status: DLQStatus }) {
  return <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>;
}
