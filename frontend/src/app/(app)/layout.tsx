"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { agentRunsAreOn, peoplePage } from "@/lib/agent-runs";
import { useAuth } from "@/lib/auth";
import { useClerkSync } from "@/lib/providers/clerk-sync";
import { apiFetch } from "@/lib/api";
import type { Notification } from "@/lib/types";
import { Avatar, AgentTypeBadge } from "@/lib/ui";
import { toast } from "sonner";
import { BrandMark, Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NoWorkspace } from "@/components/NoWorkspace";
import { WorkspaceInvitations } from "@/components/WorkspaceInvitations";
import {
  LayoutDashboard,
  Kanban,
  Users,
  Rocket,
  SearchCheck,
  Settings,
  Power,
  CreditCard,
  Bell,
  LogOut,
  Building2,
  Timer,
  Layers,
  Menu,
  X,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects", label: "Projects & Kanban", icon: Kanban },
  { href: "/pulse", label: "Pulse", icon: Timer },
  { href: "/team", label: peoplePage(), icon: Users },
  { href: "/deployments", label: "Deployments", icon: Rocket },
  { href: "/queues", label: "Queues & DLQ", icon: Layers },
  { href: "/ai-access", label: "AI access", icon: Power },
  { href: "/compliance", label: "SEO audits", icon: SearchCheck },
  { href: "/settings", label: "Workspace settings", icon: Settings },
];

/** Pages for the people who run TeamFlow itself. */
const STAFF_PAGES = ["/queues", "/ai-access"];

/** The pages about AI agents belong to "People & AI agents". */
function isOpen(href: string, pathname: string) {
  const within = (base: string) => pathname === base || pathname.startsWith(base + "/");
  return within(href) || (href === "/team" && within("/agents"));
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { isSyncing } = useClerkSync();
  const pathname = usePathname();
  const router = useRouter();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!loading && !isSyncing && !user) router.replace("/login");
  }, [user, loading, isSyncing, router]);

  useEffect(() => {
    if (!user) return;
    apiFetch<Notification[]>("/notifications/")
      .then((data) => {
        if (Array.isArray(data)) setNotifications(data);
        else if (data && typeof data === "object" && "results" in data) {
          setNotifications((data as { results: Notification[] }).results || []);
        }
      })
      .catch(() => {});
  }, [user]);

  const markAllRead = async () => {
    try {
      await apiFetch("/notifications/read_all/", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      toast.success("All notifications marked as read");
    } catch {
      toast.error("Failed to mark notifications as read");
    }
  };

  const markSingleRead = async (id: number) => {
    try {
      await apiFetch(`/notifications/${id}/read/`, { method: "POST" });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch {}
  };

  if (loading || isSyncing || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-ink-muted font-medium">
        <div className="flex flex-col items-center gap-3">
          <BrandMark className="h-6 w-6 animate-pulse motion-reduce:animate-none" />
          <span className="type-overline text-ink-muted">
            {isSyncing ? "Synchronizing Clerk identity…" : "Loading workspace…"}
          </span>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const isAi = Boolean(user.is_ai_agent);

  // The server refuses everyone else; this only hides links that would lead nowhere.
  const navItems = NAV.filter((item) => user.is_staff || !STAFF_PAGES.includes(item.href));
  const needsWorkspace = !user.organization && !user.is_staff;
  if (user.role === "admin" || user.role === "ceo") {
    navItems.push({ href: "/billing", label: "Billing & plans", icon: CreditCard });
  }

  return (
    <div className="flex min-h-screen bg-bg text-ink transition-colors duration-150">
      {/* Sidebar */}
      <aside aria-label="Workspace sidebar" className="hidden w-64 shrink-0 flex-col border-r border-line bg-surface p-4 md:flex justify-between transition-colors duration-150">
        <div className="space-y-5">
          {/* Workspace Brand Header */}
          <div className="flex items-center gap-3 px-2 py-1">
            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 group rounded-control focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
              aria-label="TeamFlow home"
            >
              <Wordmark />
            </Link>

            {user.organization_tier && (
              <span className="ml-auto rounded-sm bg-surface-raised px-2 py-0.5 text-caption font-bold text-ink-muted border border-line capitalize">
                {user.organization_tier}
              </span>
            )}
          </div>

          {/* Active Workspace Selector Card */}
          <Link
            href="/settings"
            className="px-3 py-2.5 rounded-control border border-line bg-surface text-xs text-ink flex items-center justify-between hover:border-line-strong hover:bg-surface-raised transition group cursor-pointer"
            title="Manage workspace & switch tenants"
          >
            <div className="flex items-center gap-2 truncate">
              <Building2 className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
              <span className="font-semibold text-ink truncate">{user.organization_name || "Workspace"}</span>
            </div>
            <span className="flex shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse motion-reduce:animate-none" title="System online" aria-label="System online"></span>
          </Link>

          {/* Navigation Links */}
          <nav aria-label="Primary navigation" className="space-y-1">
            <div className="type-overline px-2 pb-1.5 text-ink-muted">
              Workspace platform
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isOpen(item.href, pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between rounded-control h-9 px-2 text-[14px] font-semibold transition-colors duration-150 group cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none ${
                    active
                      ? "bg-red-soft text-red-text"
                      : "text-ink-muted hover:bg-surface-raised hover:text-ink"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="space-y-2 pt-4 border-t border-line">
          <Link
            href="/profile"
            className={buttonVariants({ variant: "secondary", className: "w-full justify-between" })}
            aria-label="View my profile"
          >
            <div className="flex items-center gap-2 truncate">
              <span className="truncate font-bold text-ink">{user.name || user.email}</span>
            </div>
            <AgentTypeBadge role={user.role} isAi={isAi} />
          </Link>

          <button
            type="button"
            onClick={logout}
            className={buttonVariants({ variant: "ghost", className: "w-full" })}
            aria-label="Sign out of workspace"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer Overlay */}
      {mobileMenuOpen && (
        <div
          id="mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-50 md:hidden flex"
        >
          <div
            className="fixed inset-0 bg-overlay animate-in fade-in duration-200"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full bg-surface border-r border-line p-4 flex flex-col justify-between shadow-modal z-10 animate-in slide-in-from-left duration-200 transition-colors">
            <div className="space-y-5">
              <div className="flex items-center justify-between px-2 py-1">
                <Link
                  href="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5"
                  aria-label="TeamFlow home"
                >
                  <Wordmark />
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1 rounded-control text-ink-muted hover:text-ink hover:bg-surface-raised transition focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none cursor-pointer"
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {/* Active Workspace Selector Card */}
              <Link
                href="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 rounded-control border border-line bg-surface text-xs text-ink flex items-center justify-between hover:border-line-strong hover:bg-surface-raised transition group cursor-pointer"
                title="Manage workspace & switch tenants"
              >
                <div className="flex items-center gap-2 truncate">
                  <Building2 className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
                  <span className="font-semibold text-ink truncate">{user.organization_name || "Workspace"}</span>
                </div>
                <span className="flex shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse motion-reduce:animate-none" title="System online"></span>
              </Link>

              {/* Navigation Links */}
              <nav aria-label="Mobile navigation links" className="space-y-1">
                <div className="type-overline px-2 pb-1.5 text-ink-muted">
                  Workspace platform
                </div>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = isOpen(item.href, pathname);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center justify-between rounded-control h-9 px-2 text-[14px] font-semibold transition-colors duration-150 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none ${
                        active
                          ? "bg-red-soft text-red-text"
                          : "text-ink-muted hover:bg-surface-raised hover:text-ink"
                      }`}
                      aria-current={active ? "page" : undefined}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </div>
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* Mobile Footer */}
            <div className="space-y-2 pt-4 border-t border-line">
              <div className="mb-2 space-y-1.5 px-1">
                <span className="block text-caption font-semibold text-ink-muted">Thème</span>
                <ThemeToggle variant="segmented" className="w-full justify-between" />
              </div>
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className={buttonVariants({ variant: "secondary", className: "w-full justify-between" })}
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="truncate font-bold text-ink">{user.name || user.email}</span>
                </div>
                <AgentTypeBadge role={user.role} isAi={isAi} />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className={buttonVariants({ variant: "ghost", className: "w-full" })}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main App Content Viewport */}
      <div className="flex min-w-0 flex-1 flex-col bg-bg transition-colors duration-150">
        {/* App Header */}
        <header role="banner" className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-line bg-surface px-4 sm:px-6 transition-colors duration-150">
          {/* Left: Mobile Toggle & Breadcrumbs / Title */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-1.5 rounded-control text-ink-muted hover:bg-surface-raised hover:text-ink transition focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none cursor-pointer"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-drawer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            <h1 className="text-sm font-bold text-ink">
              {navItems.find((n) => isOpen(n.href, pathname))?.label ?? "TeamFlow"}
            </h1>

            {/* Live Swarm Status Pill */}
            {agentRunsAreOn() && (
              <div className="hidden lg:inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface-raised px-2.5 py-0.5 text-caption font-semibold text-ink-muted">
                <span className="flex shrink-0 h-1.5 w-1.5 rounded-full bg-success-text animate-pulse motion-reduce:animate-none" aria-hidden="true"></span>
                <span>AI agent swarm (10 seats)</span>
              </div>
            )}
          </div>

          {/* Right Toolbar */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Theme Toggle Button (Mode Clair / Mode Sombre) */}
            <ThemeToggle />

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifMenu(!showNotifMenu)}
                className="relative p-2 rounded-control text-ink-muted hover:bg-surface-raised hover:text-ink transition cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
                aria-label={`Notifications, ${unreadCount} unread`}
                aria-expanded={showNotifMenu}
                aria-haspopup="true"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-hover text-caption font-bold text-on-red">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div
                  role="region"
                  aria-label="Notifications panel"
                  className="absolute right-0 mt-2 w-80 rounded-modal bg-surface-overlay p-3.5 shadow-modal border border-line z-50 animate-in fade-in slide-in-from-top-2 duration-150 text-ink"
                >
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-line">
                    <span className="type-overline text-ink">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-caption text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none rounded-sm"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-ink-muted py-4 text-center">No notifications yet</p>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div
                          key={n.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            markSingleRead(n.id);
                            if (n.link) router.push(n.link);
                            setShowNotifMenu(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              markSingleRead(n.id);
                              if (n.link) router.push(n.link);
                              setShowNotifMenu(false);
                            }
                          }}
                          className={`p-2.5 rounded-control text-xs cursor-pointer transition focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none ${
                            n.is_read
                              ? "bg-bg text-ink-muted hover:bg-surface-raised"
                              : "bg-surface-raised text-ink font-medium border border-line hover:border-line-strong"
                          }`}
                        >
                          <div className="font-semibold text-ink">{n.title}</div>
                          <div className="text-caption text-ink-muted mt-0.5">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Pill */}
            <Link
              href="/profile"
              className="flex items-center gap-3 pl-3 border-l border-line rounded-control focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none group cursor-pointer"
              aria-label="User profile settings"
            >
              <div className="text-right hidden sm:block">
                <div className="text-xs font-bold text-ink leading-tight flex items-center justify-end gap-1.5 group-hover:text-ink transition">
                  <span>{user.name || user.email}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-end gap-1.5">
                  <AgentTypeBadge role={user.role} isAi={isAi} />
                </div>
              </div>
              <Avatar name={user.name} email={user.email} size={34} showStatus={true} status="active" />
            </Link>
          </div>
        </header>

        {/* Main Content Area */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 overflow-auto p-6 lg:p-8 bg-bg text-ink focus:outline-none transition-colors duration-150"
        >
          <WorkspaceInvitations />
          {needsWorkspace ? <NoWorkspace /> : children}
        </main>
      </div>
    </div>
  );
}
