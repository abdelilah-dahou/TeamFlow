"use client";

import { useState, useEffect } from "react";
import { CreditCard } from "lucide-react";
import { toast } from "sonner";
import { PlanColumn } from "@/components/billing/plan-column";
import { Bone } from "@/components/skeletons/Bone";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { apiErrorDetail, createCheckoutSession, createPortalSession, mockConfirmSubscription } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBillingPlans } from "@/lib/queries";
import { safeExternalHref } from "@/lib/safe-url";
import { valueLabel } from "@/lib/utils";

/** Payment pages are always on another site; anything but a web address is refused. */
function openPayment(url: string) {
  const address = safeExternalHref(url);
  if (!address) throw new Error("The payment page has no valid address.");
  window.location.assign(address);
}

export default function BillingPage() {
  const { user, refreshUser } = useAuth();
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const { data: plans = [], isLoading, isError, refetch } = useBillingPlans();

  const currentTier = user?.organization_tier || "starter";
  const currentStatus = user?.organization_status || "active";

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("success") === "true") {
        void refreshUser();
        toast.success("Your plan has changed");
      } else if (params.get("canceled") === "true") {
        toast.info("Nothing was bought. Your plan stays the same.");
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
        toast.success(`Your plan is now ${tier}. This is the test mode: nothing was paid.`);
      } else {
        openPayment(session.url);
      }
    } catch (err: unknown) {
      toast.error(apiErrorDetail(err, "The payment page could not be opened."));
    } finally {
      setLoadingTier(null);
    }
  };

  const handleManagePortal = async () => {
    setLoadingTier("portal");
    try {
      const session = await createPortalSession(window.location.href);
      if (session.mock) {
        toast.info("There is no payment page in the test mode.");
      } else {
        openPayment(session.url);
      }
    } catch (err: unknown) {
      toast.error(apiErrorDetail(err, "The payment page could not be opened."));
    } finally {
      setLoadingTier(null);
    }
  };

  const canBuy = plans.some((plan) => plan.checkout_available);

  return (
    <>
      <PageHeader
        title="Billing & subscription plans"
        description={
          <>
            {user?.organization_name || "This workspace"} is on the <strong className="text-ink">{valueLabel(currentTier)}</strong> plan
            {currentStatus === "active" ? "." : `, which is ${valueLabel(currentStatus).toLowerCase()}.`}
          </>
        }
        actions={
          currentTier !== "starter" && (
            <Button variant="secondary" onClick={handleManagePortal} disabled={loadingTier !== null} isLoading={loadingTier === "portal"}>
              <CreditCard className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <span>Manage subscription</span>
            </Button>
          )
        }
      />
      {isLoading && (
        <div role="status">
          <span className="sr-only">Loading the plans</span>
          <Bone className="h-80 rounded-card" />
        </div>
      )}
      {isError && <LoadError what="The plans" onRetry={() => void refetch()} />}
      {plans.length > 0 && (
        <div className="grid divide-line rounded-card border border-line bg-surface max-md:divide-y md:grid-cols-3 md:divide-x">
          {plans.map((plan) => (
            <PlanColumn
              key={plan.tier}
              plan={plan}
              isCurrent={currentTier === plan.tier}
              isBusy={loadingTier !== null}
              isLoading={loadingTier === plan.tier}
              onChoose={() => void handleSubscribe(plan.tier)}
            />
          ))}
        </div>
      )}
      {plans.length > 0 && !canBuy && (
        <p className="mt-4 max-w-prose text-sm text-ink-muted">
          Plans cannot be bought here yet, because payment is not set up on this TeamFlow. Ask the person who runs it.
        </p>
      )}
    </>
  );
}
