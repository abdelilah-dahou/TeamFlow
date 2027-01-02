import { ValidationContractCard, type ValidationItem } from "@/components/generative/ValidationContractCard";
import type { Task } from "@/lib/types";

/** What has to be true before the ticket is done. */
export function TicketCriteria({ ticket, onScore }: { ticket: Task; onScore: (score: number) => void }) {
  const clauses = ticket.validation_contract ?? [];
  if (clauses.length === 0) {
    return (
      <p className="max-w-[56ch] text-sm text-ink-muted">
        This ticket has no criteria. An agent that plans a ticket writes them here; for your own tickets, put them in the description.
      </p>
    );
  }
  return (
    <ValidationContractCard
      contract={{
        title: "What has to be true",
        summary: "QA checks these before the ticket is done.",
        qa_agent_name: "QA",
        qa_status: qaStatus(ticket),
        items: clauses.map((clause, index) => ({
          id: clause.id || `clause-${index}`,
          label: clause.assertion || `Criterion ${index + 1}`,
          category: (clause.category?.toLowerCase() as ValidationItem["category"]) || "functionality",
          passed: clause.status === "PASSED",
          blocker: clause.status === "FAILED" || clause.category === "Security",
          notes: clause.evidence,
        })),
      }}
      onStatusChange={(items) => onScore((items.filter((item) => item.passed).length / items.length) * 100)}
    />
  );
}

function qaStatus(ticket: Task): "passed" | "rejected" | "pending" {
  if (ticket.qa_rejected) return "rejected";
  return ticket.status === "done" ? "passed" : "pending";
}
