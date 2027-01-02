import { activityText } from "@/lib/activity";
import type { TaskActivity } from "@/lib/types";
import { Avatar, dayAndTime } from "@/lib/ui";

/** Who did what with the ticket, and when. */
export function TicketHistory({ items }: { items: TaskActivity[] }) {
  if (items.length === 0) return <p className="text-sm text-ink-muted">Nothing has changed since the ticket was written.</p>;
  return (
    <ul className="space-y-4">
      {items.map((item) => {
        const name = item.actor_detail?.name || "Somebody who left";
        const reason = item.details?.reason;
        return (
          <li key={item.id} className="flex gap-3 text-xs">
            <Avatar name={name} size={28} isAi={item.actor_detail?.is_ai_agent} />
            <div className="min-w-0">
              <p className="text-ink-muted">
                <span className="font-semibold text-ink">{name}</span> {activityText(item.action, item.details)}
              </p>
              {typeof reason === "string" && reason && <p className="whitespace-pre-wrap text-ink">{reason}</p>}
              <time className="text-caption text-ink-muted">{dayAndTime(item.created_at)}</time>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
