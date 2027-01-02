import Link from "next/link";
import { FolderGit2 } from "lucide-react";

/** Where a workspace connects its GitHub account. */
export const CONNECT_GITHUB_HREF = "/settings?tab=integrations";

/** Shown in place of an action that needs a repository, when the project has none. */
export function RepositoryNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="note" className="flex items-start gap-2 rounded-control border border-line bg-surface-sunken p-3 text-sm text-ink-muted">
      <FolderGit2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>
        {children}{" "}
        <Link
          href={CONNECT_GITHUB_HREF}
          className="font-bold text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink"
        >
          Connect GitHub
        </Link>
      </p>
    </div>
  );
}
