import * as React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** The page this one belongs to. */
  back?: { href: string; label: string };
  /** The page's buttons, the main one last. A phone shows the main one first. */
  actions?: React.ReactNode;
}

/** How every page begins: where you are, what the page is for, and what you can do on it. */
export function PageHeader({ title, description, back, actions }: PageHeaderProps) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-3xl">
        {back && (
          <Link
            href={back.href}
            className="-ml-1 mb-1 inline-flex items-center gap-1 rounded-sm py-1 pr-1 text-xs font-medium text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>{back.label}</span>
          </Link>
        )}
        <h1 className="break-words text-[26px] font-bold leading-8 text-ink sm:text-2xl">{title}</h1>
        {description && <div className="mt-1 max-w-[64ch] text-sm text-ink-muted">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:flex-row-reverse max-sm:justify-end">{actions}</div>}
    </header>
  );
}
