import Link from "next/link";
import { FlowStory } from "@/components/FlowStory";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";

/** The ground of every page before the workspace, so that going from one to the next feels like one place. */
export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-surface text-ink">
      <aside className="hidden w-[44%] overflow-hidden max-w-2xl flex-col justify-between border-r border-line bg-surface-raised px-12 py-10 lg:flex xl:px-16">
        <Home />
        <div className="max-w-sm py-12">
          <p className="mb-8 font-display text-3xl font-bold tracking-[-0.02em]">Every ticket goes the same way, whoever works on it.</p>
          <FlowStory />
        </div>
        <span aria-hidden="true" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6 lg:justify-end">
          <span className="lg:hidden">
            <Home />
          </span>
          <ThemeToggle />
        </div>
        <main id="main-content" className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center px-4 pb-20 pt-6">
          {children}
        </main>
      </div>
    </div>
  );
}

function Home() {
  return (
    <Link
      href="/"
      aria-label="TeamFlow, start page"
      className="inline-flex h-11 items-center self-start rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <Wordmark />
    </Link>
  );
}

/** The title and the line under it, in the same place on each of these pages. */
export function AuthHeading({ title, text }: { title: string; text: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-1 text-sm text-ink-muted">{text}</p>
    </div>
  );
}
