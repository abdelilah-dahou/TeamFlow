"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { useClerkSync } from "@/lib/providers/clerk-sync";
import { cn } from "@/lib/utils";
import { NoWorkspace } from "@/components/NoWorkspace";
import { WorkspaceInvitations } from "@/components/WorkspaceInvitations";
import { PhoneTabs, PhoneTopBar } from "@/components/shell/phone-frame";
import { Sidebar } from "@/components/shell/sidebar";
import { useNotifications } from "@/components/shell/use-notifications";
import { Waiting } from "@/components/shell/waiting";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { isSyncing } = useClerkSync();
  const pathname = usePathname();
  const router = useRouter();
  const notifications = useNotifications(user);

  useEffect(() => {
    if (!loading && !isSyncing && !user) router.replace("/login");
  }, [user, loading, isSyncing, router]);

  if (loading || isSyncing || !user) {
    return <Waiting text={isSyncing ? "Signing you in…" : "Opening your workspace…"} />;
  }

  const needsWorkspace = !user.organization && !user.is_staff;
  // A board uses the whole screen; anything else reads better when its lines stay short.
  const isBoard = /^\/projects\/[^/]+$/.test(pathname);

  return (
    <div className="flex min-h-dvh bg-bg text-ink">
      <Sidebar user={user} logout={logout} notifications={notifications} />
      <div className="flex min-w-0 flex-1 flex-col">
        <PhoneTopBar user={user} notifications={notifications} />
        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            "w-full flex-1 px-4 pb-28 pt-5 focus:outline-none sm:px-6 md:pb-12 md:pt-8 lg:px-10",
            !isBoard && "max-w-[1240px]"
          )}
        >
          <WorkspaceInvitations />
          {needsWorkspace ? <NoWorkspace /> : children}
        </main>
        <PhoneTabs user={user} logout={logout} />
      </div>
    </div>
  );
}
