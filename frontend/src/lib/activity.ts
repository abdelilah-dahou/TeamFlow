import type { TaskStatus } from "./types";
import { STAGES } from "./ui";
import { valueLabel } from "./utils";

const stage = (value: unknown): string => STAGES.find((known) => known.value === (value as TaskStatus))?.label ?? String(value);

/** What somebody did with a ticket, to put after their name: 'moved it to "QA"'. */
export function activityText(action: string, details?: Record<string, unknown> | null): string {
  if (action === "created") return "wrote the ticket";
  if (action === "status_changed") return details?.to ? `moved it to "${stage(details.to)}"` : "moved it";
  if (action === "qa_validated") return "approved it in QA";
  if (action === "qa_rejected") return "sent it back from QA";
  return valueLabel(action);
}
