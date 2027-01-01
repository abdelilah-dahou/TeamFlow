import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { ContributionItem } from "@/lib/contributions";
import { longDate, today } from "@/lib/calendar-days";
import { safeExternalHref } from "@/lib/safe-url";
import { KINDS } from "./kinds";

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const LINK =
  "rounded-sm font-semibold text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

function Item({ item }: { item: ContributionItem }) {
  const { icon: Icon, one } = KINDS[item.kind];
  const href = safeExternalHref(item.url);
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm text-ink">{item.title}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-muted">
          <span>{one}</span>
          <time dateTime={item.occurred_at}>{TIME.format(new Date(item.occurred_at))}</time>
          <Link href={`/projects/${item.project_id}`} className={LINK}>
            {item.project_name}
          </Link>
          {item.task_id && <span>Ticket #{item.task_id}</span>}
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
              Open on {new URL(href).hostname}
              <ExternalLink className="ml-1 inline h-3 w-3" aria-hidden="true" />
              <span className="sr-only"> (new tab)</span>
            </a>
          )}
        </p>
      </div>
    </li>
  );
}

/** The work itself, newest first, under the day it was done. */
export function ContributionFeed({ items }: { items: ContributionItem[] }) {
  const days: { day: string; items: ContributionItem[] }[] = [];
  for (const item of items) {
    const day = today(new Date(item.occurred_at));
    if (days.at(-1)?.day !== day) days.push({ day, items: [] });
    days.at(-1)!.items.push(item);
  }
  return (
    <div className="space-y-4">
      {days.map(({ day, items: done }) => (
        <section key={day} aria-label={longDate(day)}>
          <h3 className="mb-1.5 text-xs font-semibold text-ink-muted">{longDate(day)}</h3>
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {done.map((item) => (
              <Item key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
