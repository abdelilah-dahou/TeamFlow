"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { toast } from "sonner";
import {
  ShieldCheck,
  Bot,
  Database,
  Kanban,
  Activity,
  Rocket,
  Crown,
  Code2,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  Zap,
  Sparkles,
  Palette,
  Layers,
  Monitor,
  Tablet,
  Smartphone,
  Copy,
  Check,
  Terminal,
  Sliders,
  Play,
  FileCode,
  Eye,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PlainLanding } from "@/components/landing/PlainLanding";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { usePasswordSignIn } from "@/lib/registration";

const CLERK_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const API_DOCS_URL = process.env.NEXT_PUBLIC_API_DOCS_URL || "/api/docs/";
const SOURCE_REPOSITORY_URL = process.env.NEXT_PUBLIC_SOURCE_REPOSITORY_URL;

// Live Studio Mockup Agents
const STUDIO_AGENTS = [
  {
    role: "AI PM (Athena)",
    action: "Spec decomposition",
    message: "Decomposed prompt into 4 UI components on the Carmin tokens.",
    color: "text-ink-muted bg-surface-raised border-line",
    time: "10:42:01",
  },
  {
    role: "UI/UX designer",
    action: "Design token sync",
    message: "Applied the Carmin palette, the 4px grid, and WCAG AA contrast.",
    color: "text-ink-muted bg-surface-raised border-line",
    time: "10:42:03",
  },
  {
    role: "Senior frontend",
    action: "React component scaffolding",
    message: "Scaffolded Next.js 16 App Router view with Lucide React icons and Sonner toasts.",
    color: "text-info-text bg-info-soft border-info-text/35",
    time: "10:42:06",
  },
  {
    role: "QA engineer gate",
    action: "Acceptance validation",
    message: "Validated 18 visual regression tests and zero raw emoji compliance. APPROVED.",
    color: "text-success-text bg-success-soft border-success-text/35",
    time: "10:42:09",
  },
];

const CODE_SNIPPET = `// Generated with TeamFlow
import { Button, Card, Badge } from "@/components/ui";
import { Sparkles, ArrowRight, ShieldCheck } from "lucide-react";

export function MetricsWidget({ title, value, delta }: MetricProps) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-3">
        <Badge size="sm">Live telemetry</Badge>
        <Sparkles className="h-4 w-4 text-ink-muted" aria-hidden="true" />
      </div>
      <div className="type-numeric text-ink">{value}</div>
      <div className="flex items-center gap-1.5 text-xs text-success-text mt-2 font-mono">
        <ShieldCheck className="h-3.5 w-3.5" />
        <span>{delta} verified by the QA gate</span>
      </div>
    </Card>
  );
}`;

const ROLE_PREVIEWS = {
  designer: {
    title: "UI/UX designer studio",
    badge: "Generative UI & tokens",
    subtitle: "Define design systems, sync tokens with Figma, and inspect WCAG 2.1 AA accessibility in real time.",
    points: [
      "Carmin tokens for the dark and light themes",
      "Zero raw emoji enforcement with automatic Lucide icon substitution",
      "Interactive component inspector with instant CSS/Tailwind export",
      "Automated contrast ratio validation (> 15:1 for headers, > 9:1 for body)",
    ],
    icon: Palette,
  },
  frontend: {
    title: "Senior frontend workspace",
    badge: "Next.js 16 & micro-interactions",
    subtitle: "Live component scaffolding, optimistic client UI, and real-time Server-Sent Events (SSE) hydration.",
    points: [
      "Modular components powered by Tailwind CSS v4 and CVA primitives",
      "Interactive feedback powered by Sonner non-blocking toasts",
      "Zero layout shifts with skeleton loaders and optimistic state updates",
      "One typed API from the database to the browser",
    ],
    icon: Layers,
  },
  tech_lead: {
    title: "Tech lead orchestration deck",
    badge: "Swarm governance & RAG",
    subtitle: "Autonomous task decomposition, codebase architecture RAG, and automated pull request review queue.",
    points: [
      "Durable workflow orchestration distributing subtasks to specialists",
      "PostgreSQL + pgvector semantic search across architecture ADRs & code",
      "Automated code review and GitHub branch management",
      "Least-privilege governance: only tech lead can merge to main",
    ],
    icon: Code2,
  },
  qa: {
    title: "QA automation & decision gate",
    badge: "Quality assurance gate",
    subtitle: "Automated acceptance criteria verification with mandatory rejection feedback loop.",
    points: [
      "Strict 5-stage Kanban gate: tickets cannot close without QA sign-off",
      "Automated rejection cycle returning tickets to developer with root cause",
      "Full audit trail logged to TaskActivity stream",
      "Regression test suites integration with GitHub Actions CI",
    ],
    icon: ShieldCheck,
  },
  devops: {
    title: "DevOps & release pipelines",
    badge: "Continuous delivery",
    subtitle: "Continuous delivery, live build logs streaming, and instant 1-click rollback.",
    points: [
      "Automated release triggers upon QA validation approval",
      "Live container build and deployment logs viewer",
      "1-click instant rollback to previous stable commit SHA",
      "Multi-environment support: staging, production, and preview",
    ],
    icon: Rocket,
  },
  ceo: {
    title: "Executive & founder dashboard",
    badge: "Executive oversight",
    subtitle: "High-level visibility into company velocity, project health, and autonomous agent token expenditure.",
    points: [
      "Real-time project completion % and sprint deliverables tracking",
      "Live LLM token consumption & USD budget control per project",
      "Zero critical blocker escalation dashboard",
      "Full GDPR-compliant JSON/CSV workspace data export",
    ],
    icon: Crown,
  },
};

function AgentsLanding() {
  const { user } = useAuth();
  const router = useRouter();
  // Where Clerk is the only way in, "Sign in" leads to it; a second button would be the same.
  const showClerkButton = usePasswordSignIn() && Boolean(CLERK_PUBLISHABLE_KEY);
  const [activeRole, setActiveRole] = useState<keyof typeof ROLE_PREVIEWS>("designer");
  const [activeDevice, setActiveDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [canvasTheme, setCanvasTheme] = useState<"dark" | "light">("dark");
  const [copied, setCopied] = useState(false);
  const [studioTab, setStudioTab] = useState<"canvas" | "code" | "audit">("canvas");

  function loginWithClerk() {
    router.push("/sign-in");
  }

  function handleCopyCode() {
    navigator.clipboard.writeText(CODE_SNIPPET);
    setCopied(true);
    toast.success("Component code copied to clipboard", {
      description: "Ready to paste into your Next.js project",
    });
    setTimeout(() => setCopied(false), 2000);
  }

  const ActiveRoleIcon = ROLE_PREVIEWS[activeRole].icon;

  return (
    <div className="min-h-screen bg-bg text-ink font-sans">
      {/* Sticky Header */}
      <header className="sticky top-0 z-50 bg-surface border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2.5">
              <Wordmark />
            </Link>

            <nav className="hidden lg:flex items-center gap-6 text-xs font-semibold text-ink-muted">
              <a href="#studio" className="hover:text-ink transition">Design studio</a>
              <a href="#features" className="hover:text-ink transition">Features</a>
              <a href="#workflow" className="hover:text-ink transition">Swarm workflow</a>
              <a href="#roles" className="hover:text-ink transition">Role portals</a>
              <a href="#pricing" className="hover:text-ink transition">Pricing</a>
              <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className="hover:text-ink transition flex items-center gap-1">
                <span>API docs</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />

            {user ? (
              <Link
                href="/dashboard"
                className={buttonVariants()}
              >
                <span>Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                {showClerkButton && (
                  <button
                    onClick={loginWithClerk}
                    className={buttonVariants({ variant: "secondary", size: "sm", className: "hidden sm:inline-flex" })}
                    title="Sign in with Clerk authentication"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
                    <span>Clerk auth</span>
                  </button>
                )}

                <Link
                  href="/login"
                  className={buttonVariants({ variant: "inverse", size: "sm" })}
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-14 pb-20 lg:pt-20 lg:pb-28 border-b border-line">
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-7">
          {/* Announcement pill */}
          <div className="inline-flex items-center gap-2 rounded-sm border border-line bg-surface-raised px-3.5 py-1 text-xs font-semibold text-ink-muted">
            <span className="flex shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse"></span>
            <span>TeamFlow 2.0: autonomous design studio & generative UI engine</span>
          </div>

          {/* Main Headline */}
          <div className="max-w-4xl mx-auto space-y-4">
            <h1 className="text-4xl sm:text-6xl font-extrabold text-ink leading-[1.1]">
              Where human vision meets{" "}
              <span className="text-red-text">
                autonomous design swarms
              </span>
            </h1>
            <p className="text-base sm:text-lg text-ink-muted max-w-2xl mx-auto font-normal leading-relaxed">
              Design, scaffold, review, and ship production-ready SaaS interfaces at 10x speed with collaborative AI agent specialists powered by durable workflows and pgvector RAG.
            </p>
          </div>

          {/* Action CTAs */}
          <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
            <Link
              href="/login"
              className={buttonVariants({ size: "lg" })}
            >
              <Zap className="h-4 w-4" />
              <span>Launch design studio free</span>
            </Link>

            <a
              href="#studio"
              className={buttonVariants({ variant: "secondary", size: "lg" })}
            >
              <Play className="h-3.5 w-3.5 text-ink-muted" />
              <span>Explore live canvas</span>
            </a>
          </div>

          {/* Centerpiece: Interactive Live Design Studio Mockup */}
          <div id="studio" className="max-w-5xl mx-auto pt-8 text-left">
            <div className="rounded-modal border border-line bg-surface-overlay shadow-modal overflow-hidden transition-all duration-300">
              {/* Studio Toolbar Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 bg-bg">
                <div className="flex items-center gap-3">
                  <div className="flex h-3 w-3 gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-hover"></span>
                    <span className="h-2.5 w-2.5 rounded-full bg-warning-text"></span>
                    <span className="h-2.5 w-2.5 rounded-full bg-success-text"></span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-mono text-ink-muted">
                    <Terminal className="h-3.5 w-3.5 text-ink-muted" />
                    <span className="font-semibold text-ink">Studio canvas</span>
                    <span className="text-ink-muted">/</span>
                    <span className="truncate">project-65: TeamFlow MVP</span>
                  </div>
                </div>

                {/* Breakpoint Switcher & Controls */}
                <div className="flex items-center gap-2">
                  <div className="hidden sm:flex items-center rounded-control border border-line bg-surface p-0.5 text-xs">
                    <button
                      onClick={() => setActiveDevice("desktop")}
                      className={`p-1.5 rounded-sm transition ${activeDevice === "desktop" ? "bg-surface-overlay text-ink ring-1 ring-line-strong" : "text-ink-muted hover:text-ink"}`}
                      title="Desktop view (1280px)"
                    >
                      <Monitor className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setActiveDevice("tablet")}
                      className={`p-1.5 rounded-sm transition ${activeDevice === "tablet" ? "bg-surface-overlay text-ink ring-1 ring-line-strong" : "text-ink-muted hover:text-ink"}`}
                      title="Tablet view (768px)"
                    >
                      <Tablet className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setActiveDevice("mobile")}
                      className={`p-1.5 rounded-sm transition ${activeDevice === "mobile" ? "bg-surface-overlay text-ink ring-1 ring-line-strong" : "text-ink-muted hover:text-ink"}`}
                      title="Mobile view (375px)"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Mode switcher within mockup */}
                  <button
                    onClick={() => setCanvasTheme(canvasTheme === "dark" ? "light" : "dark")}
                    className="flex items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-raised transition"
                  >
                    <Sliders className="h-3.5 w-3.5 text-ink-muted" />
                    <span>Canvas: {canvasTheme === "dark" ? "Dark" : "Light"}</span>
                  </button>

                  <div className="flex items-center gap-1.5 text-caption font-mono font-semibold text-success-text bg-success-soft border border-success-text/35 px-2 py-0.5 rounded-sm">
                    <span className="shrink-0 h-1.5 w-1.5 rounded-full bg-success-text animate-ping"></span>
                    <span>4 agents syncing</span>
                  </div>
                </div>
              </div>

              {/* Studio Workspace 3-Column Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[440px]">
                {/* Left Column: Autonomous Agent Feed */}
                <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-line p-4 space-y-3 bg-bg">
                  <div className="flex items-center justify-between pb-1">
                    <span className="type-overline text-ink-muted">Autonomous swarm</span>
                    <span className="text-caption font-mono text-ink-muted bg-surface-raised px-2 py-0.5 rounded-sm border border-line">
                      Workflow live
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {STUDIO_AGENTS.map((ag, i) => (
                      <div
                        key={i}
                        className="rounded-control border border-line bg-surface p-3 space-y-1 hover:border-line-strong transition"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-caption font-bold px-1.5 py-0.5 rounded-sm border ${ag.color}`}>
                            {ag.role}
                          </span>
                          <span className="text-caption font-mono text-ink-muted">{ag.time}</span>
                        </div>
                        <p className="text-xs text-ink font-normal leading-relaxed pt-1">
                          {ag.message}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="p-2.5 rounded-control border border-line bg-surface-raised flex items-center justify-between text-caption text-ink-muted font-medium">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
                      <span>RAG ADR-002 grounded</span>
                    </span>
                    <span className="font-mono text-caption">Cost: $0.0034</span>
                  </div>
                </div>

                {/* Center & Right Column: Interactive Canvas & Inspector */}
                <div className="lg:col-span-8 flex flex-col">
                  {/* View Tabs */}
                  <div className="flex items-center justify-between border-b border-line px-4 py-2 bg-bg">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setStudioTab("canvas")}
                        className={`px-3 py-1 rounded-control text-xs font-bold transition flex items-center gap-1.5 ${
                          studioTab === "canvas"
                            ? "bg-surface-overlay text-ink ring-1 ring-line-strong"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Visual preview</span>
                      </button>
                      <button
                        onClick={() => setStudioTab("code")}
                        className={`px-3 py-1 rounded-control text-xs font-bold transition flex items-center gap-1.5 ${
                          studioTab === "code"
                            ? "bg-surface-overlay text-ink ring-1 ring-line-strong"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        <FileCode className="h-3.5 w-3.5" />
                        <span>React code</span>
                      </button>
                      <button
                        onClick={() => setStudioTab("audit")}
                        className={`px-3 py-1 rounded-control text-xs font-bold transition flex items-center gap-1.5 ${
                          studioTab === "audit"
                            ? "bg-surface-overlay text-ink ring-1 ring-line-strong"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Design audit</span>
                      </button>
                    </div>

                    {studioTab === "code" && (
                      <button
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1 text-caption font-semibold text-ink hover:text-ink transition cursor-pointer"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-success-text" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copied ? "Copied" : "Copy JSX"}</span>
                      </button>
                    )}
                  </div>

                  {/* Tab Body */}
                  <div className={`p-6 flex-1 flex flex-col justify-center transition-colors duration-200 ${
                    canvasTheme === "dark" ? "dark bg-bg text-ink" : "light bg-bg text-ink"
                  }`}>
                    {studioTab === "canvas" && (
                      <div className={`mx-auto w-full transition-all duration-300 ${
                        activeDevice === "mobile" ? "max-w-[340px]" : activeDevice === "tablet" ? "max-w-[540px]" : "max-w-full"
                      }`}>
                        {/* Interactive Wireframe Preview Component */}
                        <div className="rounded-card border p-5 space-y-4 shadow-float relative transition-all bg-surface border-red-line">
                          {/* Selection indicator pill */}
                          <div className="absolute -top-2.5 left-4 px-2 py-0.5 rounded-sm bg-red text-caption font-mono text-on-red font-bold flex items-center gap-1">
                            <span>Component: SwarmVelocityCard</span>
                            <span className="text-on-red">#selected</span>
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <div>
                              <div className="type-overline text-ink-muted">Live telemetry</div>
                              <h3 className="text-lg font-bold text-ink">Active agent throughput</h3>
                            </div>
                            <div className="flex h-8 w-8 items-center justify-center rounded-control bg-surface-raised text-ink-muted">
                              <Zap className="h-4 w-4" />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            <div className="p-3 rounded-control border bg-bg border-line">
                              <span className="type-overline text-ink-muted">Delivery velocity</span>
                              <div className="type-numeric mt-0.5">10.4x</div>
                              <span className="text-caption text-success-text font-mono font-medium">+24% vs sprint 4</span>
                            </div>
                            <div className="p-3 rounded-control border bg-bg border-line">
                              <span className="type-overline text-ink-muted">QA gate approval</span>
                              <div className="type-numeric mt-0.5 text-success-text">99.4%</div>
                              <span className="text-caption text-ink-muted font-mono">0 regressions</span>
                            </div>
                            <div className="col-span-2 sm:col-span-1 p-3 rounded-control border bg-bg border-line">
                              <span className="type-overline text-ink-muted">Token USD cost</span>
                              <div className="type-numeric mt-0.5">$0.042</div>
                              <span className="text-caption text-ink-muted font-mono">budget 12%</span>
                            </div>
                          </div>

                          {/* Action Preview */}
                          <div className="flex items-center justify-between pt-1 text-xs">
                            <span className="text-ink-muted">Style tokens: Carmin, radius 6px</span>
                            <button className={buttonVariants({ size: "sm" })}>
                              <span>Generate variation</span>
                              <Sparkles className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {studioTab === "code" && (
                      <div className="rounded-control border border-line bg-bg p-4 font-mono text-xs leading-relaxed text-ink overflow-x-auto max-h-[320px]">
                        <pre>{CODE_SNIPPET}</pre>
                      </div>
                    )}

                    {studioTab === "audit" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto w-full">
                        <div className="p-3.5 rounded-control border border-line bg-surface space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">WCAG AA contrast</span>
                            <span className="text-xs font-mono text-success-text font-bold">15.2:1 (AAA)</span>
                          </div>
                          <p className="text-caption text-ink-muted">Verified for every text and ground pair, in both themes.</p>
                        </div>
                        <div className="p-3.5 rounded-control border border-line bg-surface space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">Raw emojis check</span>
                            <span className="text-xs font-mono text-success-text font-bold">0 detected</span>
                          </div>
                          <p className="text-caption text-ink-muted">Strictly vector Lucide React icons in all elements.</p>
                        </div>
                        <div className="p-3.5 rounded-control border border-line bg-surface space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">Keyboard traversal</span>
                            <span className="text-xs font-mono text-success-text font-bold">100% accessible</span>
                          </div>
                          <p className="text-caption text-ink-muted">Visible focus rings on all interactive tags.</p>
                        </div>
                        <div className="p-3.5 rounded-control border border-line bg-surface space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">Interactive feedback</span>
                            <span className="text-xs font-mono text-success-text font-bold">Sonner toasts</span>
                          </div>
                          <p className="text-caption text-ink-muted">Non-blocking, accessible toast notifications.</p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Studio Footer Info */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5 bg-bg text-xs text-ink-muted">
                    <div className="flex items-center gap-2 font-mono text-caption">
                      <span className="shrink-0 h-2 w-2 rounded-full bg-success-text"></span>
                      <span>Run: ticket-65-canvas-trace</span>
                    </div>
                    <div className="flex items-center gap-4 text-caption">
                      <span>Style: <strong className="text-ink">Carmin</strong></span>
                      <span>Render: <strong className="text-ink">Next.js 16 App Router</strong></span>
                      <span className="text-success-text font-semibold">100% traced</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Bar */}
      <section className="py-12 border-b border-line bg-surface-raised">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4 text-center">
            <div className="space-y-1">
              <div className="type-numeric sm:text-4xl text-ink">10x</div>
              <div className="type-overline text-ink-muted">Design-to-code speed</div>
            </div>
            <div className="space-y-1">
              <div className="type-numeric sm:text-4xl text-ink">99.4%</div>
              <div className="type-overline text-ink-muted">QA gate pass rate</div>
            </div>
            <div className="space-y-1">
              <div className="type-numeric sm:text-4xl text-ink">384-dim</div>
              <div className="type-overline text-ink-muted">pgvector codebase RAG</div>
            </div>
            <div className="space-y-1">
              <div className="type-numeric sm:text-4xl text-success-text">100%</div>
              <div className="type-overline text-ink-muted">Vector Lucide icons</div>
            </div>
          </div>
        </div>
      </section>

      {/* How it Works: 4-Step Swarm Workflow */}
      <section id="workflow" className="py-20 lg:py-28 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <h2 className="type-overline text-ink-muted">
            Autonomous pipeline
          </h2>
          <h3 className="text-2xl sm:text-4xl font-bold text-ink">
            From natural prompt to production release
          </h3>
          <p className="text-sm text-ink-muted font-normal">
            Autonomous AI agent specialists coordinate seamlessly across a deterministic 4-stage delivery cycle.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Step 1 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-4 hover:border-line-strong transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-ink-muted">Step 01</span>
              <div className="h-8 w-8 rounded-control bg-surface-raised flex items-center justify-center text-ink-muted">
                <Bot className="h-4 w-4" />
              </div>
            </div>
            <h4 className="text-base font-bold text-ink">Prompt & WBS decomposition</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Athena (AI PM) parses requirements, generates work breakdown structure (WBS), estimates token budget, and assigns specialist tickets.
            </p>
          </div>

          {/* Step 2 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-4 hover:border-line-strong transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-ink-muted">Step 02</span>
              <div className="h-8 w-8 rounded-control bg-surface-raised flex items-center justify-center text-ink-muted">
                <Palette className="h-4 w-4" />
              </div>
            </div>
            <h4 className="text-base font-bold text-ink">Generative UI & token sync</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              UI/UX designer applies the Carmin tokens for both themes, drafts wireframe layouts, and verifies WCAG 2.1 AA accessibility standards.
            </p>
          </div>

          {/* Step 3 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-4 hover:border-info-text/35 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-info-text">Step 03</span>
              <div className="h-8 w-8 rounded-control bg-info-soft flex items-center justify-center text-info-text">
                <Code2 className="h-4 w-4" />
              </div>
            </div>
            <h4 className="text-base font-bold text-ink">Full-stack code & PR</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Senior frontend & backend agents query pgvector RAG, implement Next.js 16 components and API endpoints, and open GitHub PRs.
            </p>
          </div>

          {/* Step 4 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-4 hover:border-success-text/35 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-success-text">Step 04</span>
              <div className="h-8 w-8 rounded-control bg-success-soft flex items-center justify-center text-success-text">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </div>
            <h4 className="text-base font-bold text-ink">QA gate & 1-click rollback</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              QA gate enforces automated validation tests. Upon sign-off, DevOps triggers staging releases with instant 1-click rollback capability.
            </p>
          </div>
        </div>
      </section>

      {/* Core Features Bento Grid */}
      <section id="features" className="py-20 lg:py-28 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <h2 className="type-overline text-ink-muted">
            Features
          </h2>
          <h3 className="text-2xl sm:text-4xl font-bold text-ink">
            Engineered for high-velocity product teams
          </h3>
          <p className="text-sm text-ink-muted font-normal">
            Everything required to design, scaffold, test, and release modern SaaS applications.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Card 1 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-3 hover:border-line-strong transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-surface-raised text-ink-muted border border-line">
              <Sparkles className="h-5 w-5" />
            </div>
            <h4 className="text-base font-bold text-ink">Generative UI studio</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Natural language prompts synthesized into clean React 19 + Tailwind CSS v4 code, built from the Carmin components.
            </p>
          </div>

          {/* Card 2 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-3 hover:border-line-strong transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-surface-raised text-ink-muted border border-line">
              <Bot className="h-5 w-5" />
            </div>
            <h4 className="text-base font-bold text-ink">Multi-agent swarm</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Durable workflows coordinating tech lead, backend, frontend, QA, DevOps, and SEO agents with automatic loop controls.
            </p>
          </div>

          {/* Card 3 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-3 hover:border-info-text/35 transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-info-soft text-info-text border border-info-text/35">
              <Database className="h-5 w-5" />
            </div>
            <h4 className="text-base font-bold text-ink">PostgreSQL + pgvector RAG</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Single datastore serving relational app models and 384-dimensional vector embeddings. Ground agent PRs in architectural specs and ADRs.
            </p>
          </div>

          {/* Card 4 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-3 hover:border-success-text/35 transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-success-soft text-success-text border border-success-text/35">
              <Kanban className="h-5 w-5" />
            </div>
            <h4 className="text-base font-bold text-ink">5-stage Kanban & QA gate</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Enforce strict review gates (todo → in_progress → in_review → qa → done). QA rejection triggers automatic feedback with root cause logging.
            </p>
          </div>

          {/* Card 5 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-3 hover:border-warning-text/35 transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-warning-soft text-warning-text border border-warning-text/35">
              <Activity className="h-5 w-5" />
            </div>
            <h4 className="text-base font-bold text-ink">Run history</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Every agent run keeps its steps, messages, tokens, cost in USD and duration on the ticket it belongs to.
            </p>
          </div>

          {/* Card 6 */}
          <div className="rounded-card border border-line bg-surface p-6 space-y-3 hover:border-line-strong transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-surface-raised text-ink-muted border border-line">
              <Rocket className="h-5 w-5" />
            </div>
            <h4 className="text-base font-bold text-ink">Pipelines & 1-click rollback</h4>
            <p className="text-xs text-ink-muted leading-relaxed">
              Staging and production deployment pipelines with live container log streaming and instant 1-click rollback to previous commit SHAs.
            </p>
          </div>
        </div>
      </section>

      {/* Role-Tailored Portals */}
      <section id="roles" className="py-20 border-y border-line bg-surface-raised">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <h2 className="type-overline text-ink-muted">
              Specialist action centers
            </h2>
            <h3 className="text-2xl sm:text-4xl font-bold text-ink">
              Tailored workspaces for every engineering persona
            </h3>
          </div>

          {/* Role Pill Switcher */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(Object.keys(ROLE_PREVIEWS) as Array<keyof typeof ROLE_PREVIEWS>).map((r) => {
              const RoleIcon = ROLE_PREVIEWS[r].icon;
              return (
                <button
                  key={r}
                  onClick={() => setActiveRole(r)}
                  className={`px-4 py-2 rounded-control text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                    activeRole === r
                      ? "bg-surface-overlay text-ink ring-1 ring-line-strong"
                      : "bg-surface text-ink-muted ring-1 ring-line hover:bg-surface-raised hover:text-ink"
                  }`}
                >
                  <RoleIcon className="h-3.5 w-3.5" />
                  <span>{ROLE_PREVIEWS[r].badge}</span>
                </button>
              );
            })}
          </div>

          {/* Role Detail Showcase Card */}
          <div className="max-w-4xl mx-auto rounded-card border border-line bg-surface p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-control bg-surface-raised border border-line text-ink-muted">
                  <ActiveRoleIcon className="h-5 w-5" />
                </div>
                <div>
                  <span className="type-overline text-ink-muted block">
                    {ROLE_PREVIEWS[activeRole].badge}
                  </span>
                  <h3 className="text-xl font-bold text-ink">{ROLE_PREVIEWS[activeRole].title}</h3>
                </div>
              </div>
              <span className="text-xs font-mono text-ink-muted bg-surface-raised px-3 py-1 rounded-control border border-line">
                Active seat: {activeRole}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed font-normal">
              {ROLE_PREVIEWS[activeRole].subtitle}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {ROLE_PREVIEWS[activeRole].points.map((pt, pIdx) => (
                <div key={pIdx} className="flex items-start gap-2.5 text-xs text-ink">
                  <CheckCircle2 className="h-4 w-4 text-ink-muted shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>

            <div className="pt-4 flex justify-end">
              <Link
                href="/login"
                className={buttonVariants({ variant: "inverse" })}
              >
                <span>Experience {ROLE_PREVIEWS[activeRole].title.split(" ")[0]} view</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-20 lg:py-28 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <h2 className="type-overline text-ink-muted">
            Simple & predictable pricing
          </h2>
          <h3 className="text-2xl sm:text-4xl font-bold text-ink">
            Scale your virtual tech organization
          </h3>
          <p className="text-sm text-ink-muted font-normal">
            Includes Stripe subscription checkout with automated webhook provisioning.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto">
          {/* Starter */}
          <div className="rounded-card border border-line bg-surface p-7 space-y-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <h4 className="text-base font-bold text-ink">Starter</h4>
                <p className="text-xs text-ink-muted mt-1">Ideal for indie developers and small projects.</p>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="type-numeric text-ink">$29</span>
                <span className="text-xs text-ink-muted">/ month</span>
              </div>
              <ul className="space-y-2.5 text-xs text-ink pt-2">
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> 5 workspace projects</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> 3 autonomous agent seats</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Carmin dark & light themes</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> 5-stage Kanban board</li>
              </ul>
            </div>
            <Link
              href="/login"
              className={buttonVariants({ variant: "secondary", className: "w-full" })}
            >
              Get started with Starter
            </Link>
          </div>

          {/* Growth (Featured) */}
          <div className="relative rounded-card border border-red-line bg-surface p-7 space-y-6 flex flex-col justify-between">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-sm border border-red-line bg-bg px-2 py-0.5 text-caption font-semibold text-red-text">
              Most popular
            </div>
            <div className="space-y-4">
              <div>
                <h4 className="text-base font-bold text-ink">Growth</h4>
                <p className="text-xs text-ink-muted mt-1">Full swarm velocity for fast-scaling engineering teams.</p>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="type-numeric text-ink">$79</span>
                <span className="text-xs text-ink-muted">/ month</span>
              </div>
              <ul className="space-y-2.5 text-xs text-ink pt-2">
                <li className="flex items-center gap-2 font-semibold text-ink"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Unlimited projects</li>
                <li className="flex items-center gap-2 font-semibold text-ink"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> All 9 specialist agent seats</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Generative UI studio & token sync</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> pgvector codebase & ADR RAG</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Staging deploys & 1-click rollback</li>
              </ul>
            </div>
            <Link
              href="/login"
              className={buttonVariants({ className: "w-full" })}
            >
              Start Growth plan
            </Link>
          </div>

          {/* Enterprise */}
          <div className="rounded-card border border-line bg-surface p-7 space-y-6 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <h4 className="text-base font-bold text-ink">Enterprise</h4>
                <p className="text-xs text-ink-muted mt-1">{CLERK_PUBLISHABLE_KEY ? "Dedicated security, Clerk SSO, and custom agent roles." : "Dedicated security and custom agent roles."}</p>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="type-numeric text-ink">$199</span>
                <span className="text-xs text-ink-muted">/ month</span>
              </div>
              <ul className="space-y-2.5 text-xs text-ink pt-2">
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Everything in Growth</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> {CLERK_PUBLISHABLE_KEY ? "Clerk SSO & multi-tenant IAM" : "Multi-tenant IAM"}</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> Unlimited run history</li>
                <li className="flex items-center gap-2"><CheckCircle2 className="h-3.5 w-3.5 text-success-text" /> 99.99% SLA & priority concierge</li>
              </ul>
            </div>
            <Link
              href="/login"
              className={buttonVariants({ variant: "secondary", className: "w-full" })}
            >
              Contact Enterprise sales
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-line bg-surface py-12 text-xs text-ink-muted">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <Wordmark />
            <span>— Autonomous design & engineering SaaS platform</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2 font-mono text-caption text-success-text">
              <span className="shrink-0 h-2 w-2 rounded-full bg-success-text"></span>
              <span>All systems operational</span>
            </div>
            <Link href="/login" className="hover:text-ink transition">Sign in</Link>
            {showClerkButton && (
              <button onClick={loginWithClerk} className="hover:text-ink transition cursor-pointer">Clerk auth</button>
            )}
            <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className="hover:text-ink transition">Swagger API</a>
            {SOURCE_REPOSITORY_URL ? <a href={SOURCE_REPOSITORY_URL} target="_blank" rel="noreferrer" className="hover:text-ink transition">Source</a> : null}
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function LandingPage() {
  return agentRunsAreOn() ? <AgentsLanding /> : <PlainLanding />;
}
