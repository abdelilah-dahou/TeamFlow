import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import type { User } from "@/lib/types";
import { valueLabel } from "@/lib/utils";

/** The workspace everything on the screen belongs to. Opens the page where another one is chosen. */
export function WorkspaceLink({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  return (
    <Link
      href="/settings?tab=workspace"
      onClick={onNavigate}
      title="Workspace settings, and change workspace"
      className="flex items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-2 transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-xs font-semibold text-ink">{user.organization_name || "Your workspace"}</span>
        {user.organization_tier && (
          <span className="block truncate text-caption text-ink-muted">{valueLabel(user.organization_tier)} plan</span>
        )}
      </span>
      <ChevronsUpDown className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
    </Link>
  );
}
