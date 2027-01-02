"use client";

import Link from "next/link";
import { ExampleTicket } from "@/components/landing/example-ticket";
import { Inside, Roles } from "@/components/landing/inside";
import { Prices } from "@/components/landing/prices";
import { ThemeToggle } from "@/components/ThemeToggle";
import { buttonVariants } from "@/components/ui/button";
import { Wordmark } from "@/components/Wordmark";
import { useAuth } from "@/lib/auth";
import { useRegistrationMode } from "@/lib/registration";

const API_DOCS_URL = process.env.NEXT_PUBLIC_API_DOCS_URL || "/api/docs/";
const SOURCE_REPOSITORY_URL = process.env.NEXT_PUBLIC_SOURCE_REPOSITORY_URL;
const TEXT_LINK =
  "inline-flex items-center rounded-sm py-1 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11";

export default function LandingPage() {
  const { user } = useAuth();
  const byInvitation = useRegistrationMode() === "invited";
  const start = user ? { href: "/dashboard", label: "Dashboard" } : { href: "/login", label: "Sign in" };

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-bg">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-4 sm:px-6">
          <Link href="/" aria-label="TeamFlow, start page" className="inline-flex h-11 items-center rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            <Wordmark />
          </Link>
          <nav aria-label="This page" className="flex gap-6 text-sm text-ink-muted max-md:hidden">
            <a href="#inside" className={TEXT_LINK}>What is in it</a>
            <a href="#prices" className={TEXT_LINK}>Prices</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link href={start.href} className={buttonVariants({ variant: "secondary" })}>
              {start.label}
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-10 py-12 sm:py-20 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div>
            <h1 className="max-w-[13ch] text-4xl font-bold tracking-[-0.03em] text-ink sm:text-6xl">Whoever does the work, you see where it stands</h1>
            <p className="mt-6 max-w-[48ch] text-base text-ink-muted">
              TeamFlow is one board for a software team of people and AI agents. Every ticket takes the same five steps, and
              keeps its comments, decisions and history.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href={start.href} className={buttonVariants({ size: "lg" })}>
                {user ? "Open your dashboard" : "Open your workspace"}
              </Link>
              {!user && byInvitation && <p className="text-sm text-ink-muted">New here? Ask your team for an invitation link.</p>}
            </div>
          </div>
          <ExampleTicket />
        </section>
        <Inside />
        <Roles />
        <Prices start={start} />
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-8 text-sm text-ink-muted sm:px-6">
          <Wordmark />
          <nav aria-label="Elsewhere" className="flex flex-wrap gap-x-6">
            <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className={TEXT_LINK}>API documentation</a>
            {SOURCE_REPOSITORY_URL && (
              <a href={SOURCE_REPOSITORY_URL} target="_blank" rel="noreferrer" className={TEXT_LINK}>Source code</a>
            )}
          </nav>
        </div>
      </footer>
    </div>
  );
}
