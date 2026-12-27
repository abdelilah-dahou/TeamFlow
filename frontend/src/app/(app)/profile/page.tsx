"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { Avatar, ROLE_COLORS, ROLE_LABELS } from "@/lib/ui";
import {
  User as UserIcon,
  Mail,
  Shield,
  Building2,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function UserProfilePage() {
  const { loading, refreshUser, user } = useAuth();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshSession = async () => {
    setRefreshing(true);
    try {
      const sessionValid = await refreshUser();
      if (!sessionValid) {
        toast.error("Failed to refresh session. Please log in again.");
        router.push("/login");
        return;
      }
      toast.success("Session refreshed");
    } catch {
      toast.error("An error occurred while refreshing session.");
    } finally {
      setRefreshing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-ink-muted text-sm">
          <RefreshCw className="h-5 w-5 animate-spin text-ink-muted" />
          <span>Loading user profile...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
        <div className="rounded-card border border-line bg-surface p-8 max-w-md w-full">
          <Shield className="h-10 w-10 text-warning-text mx-auto mb-3" />
          <h2 className="text-xl font-bold text-ink mb-2">Authentication required</h2>
          <p className="text-sm text-ink-muted mb-6">
            Please log in to view your profile and workspace settings.
          </p>
          <Link
            href="/login"
            className={buttonVariants({ className: "w-full" })}
          >
            Go to login
          </Link>
        </div>
      </div>
    );
  }

  const roleLabel = ROLE_LABELS[user.role || "member"] || user.role;
  const roleColor = ROLE_COLORS[user.role || "member"] || "bg-surface-raised text-ink border-line";

  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      {/* Back button */}
      <div className="mb-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to dashboard</span>
        </Link>
      </div>

      {/* Main Profile Card */}
      <div className="rounded-card border border-line bg-surface p-6 sm:p-8 shadow-float space-y-6">
        {/* Header with Avatar and Basic Info */}
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 pb-6 border-b border-line text-center sm:text-left">
          <Avatar name={user.name} email={user.email} size={72} showStatus status={user.user_status} />
          <div className="space-y-1.5 flex-1">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <h1 className="text-2xl font-bold text-ink">{user.name}</h1>
              <span className={`inline-flex self-center sm:self-auto items-center px-2.5 py-0.5 rounded-sm text-xs font-bold border ${roleColor}`}>
                {roleLabel}
              </span>
            </div>
            <p className="text-sm text-ink-muted flex items-center justify-center sm:justify-start gap-1.5">
              <Mail className="h-3.5 w-3.5 text-ink-muted" />
              <span>{user.email}</span>
            </p>
          </div>
        </div>

        {/* Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-control border border-line bg-bg p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <Building2 className="h-4 w-4 text-ink-muted" />
              <span>Workspace</span>
            </div>
            <p className="text-sm font-bold text-ink pl-6">
              {user.organization_name || "Default workspace"}
            </p>
            {user.organization_tier && (
              <p className="text-caption text-ink-muted pl-6 capitalize">
                Plan: <span className="text-ink font-semibold capitalize">{user.organization_tier}</span>
              </p>
            )}
          </div>

          <div className="rounded-control border border-line bg-bg p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <Shield className="h-4 w-4 text-success-text" />
              <span>Account status</span>
            </div>
            <p className="text-sm font-bold text-success-text pl-6 capitalize flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{user.user_status || "Active"}</span>
            </p>
            <p className="text-caption text-ink-muted pl-6">
              User ID: #{user.id}
            </p>
          </div>

          <div className="rounded-control border border-line bg-bg p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <UserIcon className="h-4 w-4 text-info-text" />
              <span>User type</span>
            </div>
            <p className="text-sm font-bold text-ink pl-6">
              {user.is_ai_agent ? "Autonomous AI agent" : "Human team member"}
            </p>
          </div>

          <div className="rounded-control border border-line bg-bg p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
              <RefreshCw className="h-4 w-4 text-ink-muted" />
              <span>Session management</span>
            </div>
            <p className="text-xs text-ink-muted pl-6">
              JWT tokens active with PBKDF2 authentication
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-4 border-t border-line flex flex-col sm:flex-row items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleRefreshSession}
            disabled={refreshing}
            className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Refreshing..." : "Refresh session"}</span>
          </button>

          <Link
            href="/settings"
            className={buttonVariants({ variant: "secondary", className: "w-full sm:w-auto" })}
          >
            Workspace settings
          </Link>
        </div>
      </div>
    </div>
  );
}
