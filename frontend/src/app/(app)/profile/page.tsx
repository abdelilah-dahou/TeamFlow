"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogIn, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { HeaderSkeleton, PageSkeleton, Bone } from "@/components/skeletons/Bone";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";
import { roleLabel, StatusDot, USER_STATUS_STYLES } from "@/lib/ui";
import { valueLabel } from "@/lib/utils";

export default function UserProfilePage() {
  const { loading, refreshUser, user } = useAuth();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshSession = async () => {
    setRefreshing(true);
    try {
      const sessionValid = await refreshUser();
      if (!sessionValid) {
        toast.error("Your session has ended. Sign in again.");
        router.push("/login");
        return;
      }
      toast.success("Your details are up to date");
    } catch {
      toast.error("Your details could not be loaded again.");
    } finally {
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <PageSkeleton>
        <HeaderSkeleton />
        <Bone className="h-64 max-w-2xl rounded-card" />
      </PageSkeleton>
    );
  }

  if (!user) {
    return (
      <EmptyState icon={LogIn} title="You are signed out" text="Sign in to see your profile.">
        <Link href="/login" className={buttonVariants()}>
          Go to sign-in
        </Link>
      </EmptyState>
    );
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Your profile"
        description="How the others in your workspace see you."
        actions={
          <Link href="/settings" className={buttonVariants({ variant: "secondary" })}>
            Workspace settings
          </Link>
        }
      />
      <div className="rounded-card border border-line bg-surface">
        <div className="flex items-center gap-4 p-4 sm:p-6">
          <Avatar name={user.name} email={user.email} size={64} isAi={user.is_ai_agent} />
          <div className="min-w-0">
            <h2 className="break-words text-xl font-bold">{user.name}</h2>
            <p className="break-words text-sm text-ink-muted">{user.email}</p>
          </div>
        </div>
        <Facts user={user} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4 sm:px-6">
          <p className="max-w-[46ch] flex-1 basis-60 text-xs text-ink-muted">
            Did somebody change your role or workspace? Load your details again to see it here.
          </p>
          <Button variant="secondary" onClick={handleRefreshSession} isLoading={refreshing}>
            {!refreshing && <RefreshCw className="h-4 w-4 text-ink-muted" aria-hidden="true" />}
            <span>Refresh session</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function Facts({ user }: { user: User }) {
  const status = USER_STATUS_STYLES[user.user_status || "active"];
  const facts: [string, React.ReactNode][] = [
    ["Workspace", user.organization_name || "None yet"],
    ["Role", roleLabel(user.role, user.is_ai_agent)],
    ["Plan", user.organization_tier ? valueLabel(user.organization_tier) : "None"],
    ["Status", <StatusDot key="status" dot={status.dot}>{status.label}</StatusDot>],
  ];
  return (
    <dl className="divide-y divide-line border-t border-line px-4 text-sm sm:px-6">
      {facts.map(([name, value]) => (
        <div key={name} className="flex items-center justify-between gap-6 py-3">
          <dt className="text-ink-muted">{name}</dt>
          <dd className="break-words text-right font-semibold text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
