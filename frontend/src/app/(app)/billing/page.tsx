"use client";

import { useState, useEffect } from "react";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { useAuth } from "@/lib/auth";
import { safeExternalHref } from "@/lib/safe-url";
import { createCheckoutSession, createPortalSession, mockConfirmSubscription } from "@/lib/api";
import { useBillingPlans } from "@/lib/queries";
import { toast } from "sonner";
import { CreditCard, CheckCircle2, XCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Payment pages are always on another site; anything but a web address is refused. */
function openPayment(url: string) {
  const address = safeExternalHref(url);
  if (!address) throw new Error("The payment page has no valid address.");
  window.location.assign(address);
}

const CLERK_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default function BillingPage() {
  const { user, refreshUser } = useAuth();
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const { data: plans } = useBillingPlans();

  const currentTier = user?.organization_tier || "starter";
  const currentStatus = user?.organization_status || "active";

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("success") === "true") {
        void refreshUser();
        toast.success("Subscription updated. Your workspace limits have been upgraded.");
      } else if (params.get("canceled") === "true") {
        toast.info("Checkout process cancelled.");
      }
    }
  }, [refreshUser]);

  const handleSubscribe = async (tier: string) => {
    setLoadingTier(tier);
    try {
      const session = await createCheckoutSession(
        tier,
        window.location.origin + "/billing?success=true",
        window.location.origin + "/billing?canceled=true"
      );

      if (session.mock) {
        await mockConfirmSubscription(tier);
        await refreshUser();
        toast.success(`Successfully upgraded to ${tier.toUpperCase()} plan (Developer mock mode).`);
      } else {
        openPayment(session.url);
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || "Failed to initiate subscription.");
    } finally {
      setLoadingTier(null);
    }
  };

  const handleManagePortal = async () => {
    setLoadingTier("portal");
    try {
      const session = await createPortalSession(window.location.href);
      if (session.mock) {
        toast.info("Redirecting to customer portal (Stripe test mode).");
      } else {
        openPayment(session.url);
      }
    } catch (err: unknown) {
      toast.error((err as Error).message || "Failed to load customer portal.");
    } finally {
      setLoadingTier(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="border-b border-line pb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">
          Billing & subscription plans
        </h1>
        <p className="text-xs text-ink-muted mt-1">
          Manage workspace quotas{agentRunsAreOn() && ", autonomous agent seats,"} and Stripe billing information.
        </p>
      </div>

      {/* Current Plan Overview Card */}
      <div className="bg-surface border border-line rounded-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="type-overline text-red-text">Current workspace plan</div>
            <div className="text-xl font-bold text-ink mt-1 flex items-center gap-2">
              <span><span className="capitalize">{currentTier}</span> tier</span>
              <span className="text-caption px-2 py-0.5 rounded-sm font-bold border bg-success-soft text-success-text border-success-text/35 capitalize">
                {currentStatus}
              </span>
            </div>
            <p className="text-ink-muted text-xs mt-2 max-w-xl leading-relaxed">
              {currentTier === "starter" && "Your workspace is on the starter tier with basic quotas. Upgrade to unlock more features."}
              {currentTier === "growth" && "Your workspace has unlocked advanced capabilities."}
              {currentTier === "enterprise" && `Your workspace has ${CLERK_CONFIGURED ? "dedicated Clerk SSO, " : ""}unlimited traces${CLERK_CONFIGURED ? "," : ""} and SLA support.`}
            </p>
          </div>
          {currentTier !== "starter" && (
            <button
              onClick={handleManagePortal}
              disabled={loadingTier !== null}
              className={buttonVariants({ variant: "secondary", className: "shrink-0" })}
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>{loadingTier === "portal" ? "Loading portal..." : "Manage subscription"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Plan Selection Cards */}
      <div className="grid md:grid-cols-3 gap-6">
        {plans?.map((plan) => (
          <div key={plan.tier} className={`bg-surface border rounded-card p-6 flex flex-col justify-between relative ${currentTier === plan.tier ? "border-red-line" : "border-line"}`}>
            {currentTier === plan.tier && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 border border-red-line bg-bg text-red-text text-caption font-semibold px-2 py-0.5 rounded-sm">
                Active plan
              </span>
            )}
            {currentTier !== "growth" && plan.tier === "growth" && (
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 border border-red-line bg-bg text-red-text text-caption font-semibold px-2 py-0.5 rounded-sm">
                Recommended
              </span>
            )}
            <div>
              <h3 className="font-bold text-base text-ink">{plan.name}</h3>
              <div className="my-5">
                {plan.price_label ? (
                  <span className="type-numeric text-ink">{plan.price_label}</span>
                ) : plan.tier === "enterprise" ? (
                  <span className="text-xl font-bold text-ink">Contact sales</span>
                ) : null}
              </div>
              <ul className="text-xs text-ink space-y-2.5 mb-6">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>{plan.limits.max_projects === -1 ? "Unlimited" : plan.limits.max_projects} workspace projects</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  <span>{plan.limits.max_seats === -1 ? "Unlimited" : plan.limits.max_seats} seats</span>
                </li>
                {agentRunsAreOn() && (
                  <li className={`flex items-center gap-2 ${plan.limits.ai_agent_swarm ? "" : "text-ink-muted"}`}>
                    {plan.limits.ai_agent_swarm ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                    )}
                    <span>AI agent swarm</span>
                  </li>
                )}
                <li className={`flex items-center gap-2 ${plan.limits.unlimited_traces ? "" : "text-ink-muted"}`}>
                  {plan.limits.unlimited_traces ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  )}
                  <span>Unlimited traces</span>
                </li>
                {CLERK_CONFIGURED && (
                  <li className={`flex items-center gap-2 ${plan.limits.dedicated_clerk_sso ? "" : "text-ink-muted"}`}>
                    {plan.limits.dedicated_clerk_sso ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                    )}
                    <span>Dedicated Clerk SSO</span>
                  </li>
                )}
                <li className={`flex items-center gap-2 ${plan.limits.sla_support ? "" : "text-ink-muted"}`}>
                  {plan.limits.sla_support ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success-text shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                  )}
                  <span>SLA support</span>
                </li>
              </ul>
            </div>
            <button
              onClick={() => handleSubscribe(plan.tier)}
              disabled={loadingTier !== null || currentTier === plan.tier || !plan.checkout_available}
              className={`w-full py-2.5 rounded-control text-xs font-bold transition ${
                currentTier === plan.tier
                  ? "bg-surface-raised text-ink-muted cursor-not-allowed"
                  : !plan.checkout_available
                    ? "bg-surface-raised text-ink-muted cursor-not-allowed"
                    : "bg-red text-on-red hover:bg-red-hover cursor-pointer"
              } disabled:opacity-50`}
            >
              {loadingTier === plan.tier ? "Processing..." : currentTier === plan.tier ? "Current plan" : (plan.tier === "starter" ? "Downgrade" : `Upgrade to ${plan.name}`)}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
