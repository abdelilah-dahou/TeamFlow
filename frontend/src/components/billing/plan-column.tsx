import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { BillingPlan } from "@/lib/types";

const CLERK_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
const amount = (limit: number, what: string): string => `${limit === -1 ? "Unlimited" : limit} ${what}`;

/** What the plan holds, in the same order for every plan so that they can be compared. */
function contentsOf({ limits }: BillingPlan): [string, boolean][] {
  const rows: [string, boolean][] = [
    [amount(limits.max_projects, "projects"), true],
    [amount(limits.max_seats, "seats"), true],
    ["AI agents", limits.ai_agent_swarm],
    ["Unlimited run history", limits.unlimited_traces],
    ["SLA support", limits.sla_support],
  ];
  if (CLERK_CONFIGURED) rows.splice(4, 0, ["Dedicated Clerk SSO", limits.dedicated_clerk_sso]);
  return rows;
}

interface PlanColumnProps {
  plan: BillingPlan;
  isCurrent: boolean;
  isBusy: boolean;
  isLoading: boolean;
  onChoose: () => void;
}

export function PlanColumn({ plan, isCurrent, isBusy, isLoading, onChoose }: PlanColumnProps) {
  return (
    <section aria-label={plan.name} className="flex flex-col p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-bold text-ink">{plan.name}</h3>
        {isCurrent && (
          <span className="flex items-center gap-2 text-xs font-semibold text-ink">
            <span className="h-2 w-2 rotate-45 bg-red" aria-hidden="true" />
            Your plan
          </span>
        )}
      </div>
      {plan.price_label && <p className="type-numeric mt-1 text-ink">{plan.price_label}</p>}
      <ul className="my-5 space-y-2 text-sm">
        {contentsOf(plan).map(([text, included]) => (
          <li key={text} className={included ? "flex items-center gap-2 text-ink" : "flex items-center gap-2 text-ink-muted"}>
            {included ? (
              <Check className="h-4 w-4 shrink-0 text-success-text" aria-hidden="true" />
            ) : (
              <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {!included && <span className="sr-only">Not included: </span>}
              {text}
            </span>
          </li>
        ))}
      </ul>
      {!isCurrent && plan.checkout_available && (
        <Button className="mt-auto w-full" disabled={isBusy} isLoading={isLoading} onClick={onChoose}>
          Change to {plan.name}
        </Button>
      )}
      {!plan.price_label && plan.tier === "enterprise" && <p className="mt-auto text-sm text-ink-muted">Contact sales</p>}
    </section>
  );
}
