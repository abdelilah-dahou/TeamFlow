import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

/** The prices of the start page. What a plan holds is what the API lets a workspace on that plan do. */
const PLANS = [
  { name: "Starter", price: "$29", holds: ["3 projects", "3 seats"] },
  { name: "Growth", price: "$79", holds: ["20 projects", "10 seats", "AI agents"] },
  { name: "Enterprise", price: "$199", holds: ["100 projects", "50 seats", "AI agents", "Unlimited run history"] },
];

export function Prices({ start }: { start: { href: string; label: string } }) {
  return (
    <section id="prices" aria-labelledby="prices-title" className="scroll-mt-20 border-t border-line py-16 sm:py-20">
      <h2 id="prices-title" className="text-2xl font-bold sm:text-3xl">
        Prices
      </h2>
      <p className="mt-2 max-w-[56ch] text-sm text-ink-muted">Every plan has the whole board, Pulse, deployments and the history of every ticket.</p>
      <div className="mt-8 grid divide-line rounded-card border border-line bg-surface max-md:divide-y md:grid-cols-3 md:divide-x">
        {PLANS.map(({ name, price, holds }) => (
          <section key={name} aria-label={name} className="p-5 sm:p-6">
            <h3 className="text-base font-bold">{name}</h3>
            <p className="mt-1">
              <span className="type-numeric">{price}</span> <span className="text-sm text-ink-muted">a month</span>
            </p>
            <ul className="mt-4 space-y-1 text-sm">
              {holds.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm text-ink-muted">
        You choose the plan inside your workspace.
        <Link href={start.href} className={buttonVariants({ variant: "secondary" })}>
          {start.label}
        </Link>
      </p>
    </section>
  );
}
