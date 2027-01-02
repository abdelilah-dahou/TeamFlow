"use client";

import Link from "next/link";
import { ArrowRight, History, Kanban, Rocket, ShieldCheck, Timer, Users, type LucideIcon } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

const FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: Kanban, title: "Projects and tickets", text: "Every project has a board with five columns: to do, in progress, in review, QA and done." },
  { icon: ShieldCheck, title: "A QA step before done", text: "A ticket in QA is approved or sent back. The reason for sending it back stays on the ticket." },
  { icon: History, title: "A history on every ticket", text: "Comments and changes are kept with the ticket, so you can see who did what and when." },
  { icon: Users, title: "People and roles", text: "Invite people to your workspace by link and choose what each of them may do." },
  { icon: Timer, title: "Pulse", text: "Plan your own day from your tickets and keep track of the time you focus on them." },
  { icon: Rocket, title: "Deployments", text: "See the releases of your projects, their status and their logs in one list." },
];

const STEPS = [
  { title: "Make a project", text: "Name it and say what it is for." },
  { title: "Write the tickets", text: "Give each one a priority, a due date and somebody who does it." },
  { title: "Follow the work", text: "Tickets move over the board until they pass QA." },
];

/** The first page where the built-in AI agents are switched off: it names only what people can use here. */
export function PlainLanding() {
  const { user } = useAuth();
  const start = user ? { href: "/dashboard", label: "Dashboard" } : { href: "/login", label: "Sign in" };
  return (
    <div className="min-h-screen bg-bg font-sans text-ink">
      <header className="sticky top-0 z-50 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="TeamFlow">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link href={start.href} className={buttonVariants({ variant: "inverse", size: "sm" })}>
              {start.label}
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="max-w-3xl space-y-6 py-16 sm:py-24">
          <h1 className="text-4xl font-extrabold leading-[1.1] text-ink sm:text-6xl">
            Your team&apos;s projects, <span className="text-red-text">from first ticket to done</span>
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
            TeamFlow keeps the projects, tickets, reviews and releases of a software team in one workspace.
          </p>
          <Link href={start.href} className={buttonVariants({ size: "lg" })}>
            <span>{user ? "Open your dashboard" : "Open your workspace"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>

        <section aria-labelledby="features" className="space-y-6 border-t border-line py-14">
          <h2 id="features" className="text-2xl font-bold text-ink">What you can do here</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="space-y-2 rounded-card border border-line bg-surface p-5">
                <Icon className="h-5 w-5 text-ink-muted" aria-hidden="true" />
                <h3 className="text-base font-bold text-ink">{title}</h3>
                <p className="text-sm leading-relaxed text-ink-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="steps" className="space-y-6 border-t border-line py-14">
          <h2 id="steps" className="text-2xl font-bold text-ink">How it goes</h2>
          <ol className="grid gap-6 sm:grid-cols-3">
            {STEPS.map(({ title, text }, index) => (
              <li key={title} className="space-y-1">
                <span className="font-mono text-sm font-bold text-red-text">{index + 1}</span>
                <h3 className="text-base font-bold text-ink">{title}</h3>
                <p className="text-sm leading-relaxed text-ink-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-ink-muted sm:px-6">TeamFlow</p>
      </footer>
    </div>
  );
}
