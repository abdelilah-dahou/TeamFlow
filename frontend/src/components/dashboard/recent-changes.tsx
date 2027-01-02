import { Panel } from "@/components/ui/card";
import { activityText } from "@/lib/activity";
import type { ActivityFeedItem } from "@/lib/types";
import { Avatar, dayAndTime } from "@/lib/ui";

/** What people and agents did last, newest first. */
export function RecentChanges({ items }: { items: ActivityFeedItem[] }) {
  return (
    <Panel title="Recent changes">
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">When somebody writes or moves a ticket, it shows here.</p>
      ) : (
        <ul className="space-y-4">
          {items.slice(0, 8).map((item) => {
            const name = item.actor_detail?.name || "Somebody who left";
            return (
              <li key={item.id} className="flex gap-3">
                <Avatar name={name} size={28} isAi={item.actor_detail?.is_ai_agent} />
                <div className="min-w-0 text-xs text-ink-muted">
                  <p>
                    <span className="font-semibold text-ink">{name}</span> {activityText(item.action, item.details)}:{" "}
                    <span className="text-ink">{item.task_title}</span>
                  </p>
                  <p className="text-caption">{dayAndTime(item.created_at)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
