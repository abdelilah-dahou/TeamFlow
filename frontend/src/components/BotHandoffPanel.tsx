"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { apiErrorDetail, apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface BotHandoff {
  can_send: boolean;
  bot: string | null;
  /** The bots this ticket could be assigned to. Empty for who may not send, and where the relay is off. */
  bots: Array<{ id: number; name: string }>;
  content_hash: string;
  ticket: {
    title: string;
    description: string;
  };
  handoff: {
    agent_name: string;
    status: "queued" | "delivering" | "waiting" | "answered" | "failed" | "expired";
    error: string;
  } | null;
}

/** What the person saw in the dialog. The API refuses to send when the text or the bot is another one by then. */
interface ConfirmedSnapshot {
  contentHash: string;
  title: string;
  description: string;
  bot: string | null;
}

const STATUS_TEXT = {
  queued: "will get this ticket when the relay fetches it.",
  delivering: "is being given this ticket.",
  waiting: "has this ticket. Its answer will appear in the comments.",
  answered: "answered. The answer is in the comments.",
  failed: "did not get this ticket.",
  expired: "did not answer within 24 hours.",
};
const ACTIVE = ["queued", "delivering", "waiting"];

const isEmpty = ({ can_send, handoff, bots }: BotHandoff) => !can_send && !handoff && !bots.length;

interface BotHandoffPanelProps {
  taskId: number;
  assignee: number | null;
  /** The custom agent the ticket is assigned to, if it is one. */
  agentName?: string;
  onAssign: (userId: number) => void;
  className?: string;
  /** An answer arrives as a comment, so a new count reloads the handoff's status. */
  commentCount: number;
  /** Reloads the pinned content hash if the ticket is edited while the drawer is open. */
  ticketTitle?: string;
  ticketDescription?: string;
}

/** Offers the bots for a ticket and sends it to one through the relay. Shows nothing where the feature is off. */
export function BotHandoffPanel({
  taskId,
  assignee,
  agentName = "The bot",
  onAssign,
  className,
  commentCount,
  ticketTitle = "",
  ticketDescription = "",
}: BotHandoffPanelProps) {
  const queryClient = useQueryClient();
  const [confirmed, setConfirmed] = useState<ConfirmedSnapshot | null>(null);
  const queryKey = ["bot-handoff", taskId, assignee, commentCount, ticketTitle, ticketDescription];
  const path = `/agents/bots/${taskId}/`;
  const { data, isPlaceholderData } = useQuery({
    queryKey,
    queryFn: () => apiFetch<BotHandoff>(path),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (ACTIVE.includes(query.state.data?.handoff?.status ?? "") ? 10_000 : false),
  });

  const send = useMutation({
    mutationFn: ({ contentHash, bot }: ConfirmedSnapshot) =>
      apiFetch<BotHandoff>(path, { method: "POST", body: { content_hash: contentHash, bot } }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      toast.success(`The ticket is on its way to ${agentName}`);
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey });
      toast.error(apiErrorDetail(err, "The ticket could not be sent."));
    },
    onSettled: () => setConfirmed(null),
  });

  if (!data || isEmpty(data)) return null;
  const { can_send: canSend, handoff } = data;
  const active = handoff !== null && ACTIVE.includes(handoff.status);
  const choices = canSend || active ? [] : data.bots;

  return (
    <section aria-label="Bots" className={cn("flex flex-wrap items-center justify-between gap-2 text-xs text-ink", className)}>
      <HandoffStatus handoff={handoff} ready={canSend ? agentName : null} />
      {canSend && !active && (
        <Button
          size="sm"
          variant="secondary"
          disabled={send.isPending || isPlaceholderData}
          onClick={() => setConfirmed({ contentHash: data.content_hash, ...data.ticket, bot: data.bot })}
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{handoff ? "Send again" : "Send to the bot"}</span>
        </Button>
      )}
      <BotChoices bots={choices} onAssign={onAssign} />
      {confirmed && (
        <SendDialog
          agentName={agentName}
          snapshot={confirmed}
          isSending={send.isPending}
          onClose={() => setConfirmed(null)}
          onSend={() => send.mutate(confirmed)}
        />
      )}
    </section>
  );
}

/** How far the ticket is, or that the bot it is assigned to is ready for it. */
function HandoffStatus({ handoff, ready }: { handoff: BotHandoff["handoff"]; ready: string | null }) {
  return (
    <div className="min-w-0" aria-live="polite">
      {handoff && (
        <p>
          <span className="font-bold">{handoff.agent_name}</span> {STATUS_TEXT[handoff.status]} {handoff.error}
        </p>
      )}
      {!handoff && ready && <p>{ready} can work on this as a bot on its own computer.</p>}
    </div>
  );
}

/** For a ticket that no bot has: who could take it. Sending it is a second step, after reading it. */
function BotChoices({ bots, onAssign }: { bots: BotHandoff["bots"]; onAssign: (userId: number) => void }) {
  if (!bots.length) return null;
  return (
    <div className="w-full space-y-2">
      <p>A bot can work on this ticket. Assign it to one, then send it:</p>
      <div className="flex flex-wrap gap-2">
        {bots.map(({ id, name }) => (
          <Button key={id} size="sm" variant="secondary" aria-label={`Assign to ${name}`} onClick={() => onAssign(id)}>
            <Bot className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{name}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}

interface SendDialogProps {
  agentName: string;
  snapshot: ConfirmedSnapshot;
  isSending: boolean;
  onClose: () => void;
  onSend: () => void;
}

/** Shows exactly what the bot will get. */
function SendDialog({ agentName, snapshot, isSending, onClose, onSend }: SendDialogProps) {
  return (
    <Modal isOpen onClose={onClose} title={`Send this ticket to ${agentName}?`} maxWidth="md">
      <div className="space-y-4 text-xs leading-relaxed">
        <p>
          The bot{snapshot.bot ? ` (${snapshot.bot})` : ""} gets the exact title and description shown below.
          Comments stay in TeamFlow. Its answer comes back as a comment for you to review.
        </p>
        <div className="rounded-control border border-line bg-bg p-3 space-y-1.5">
          <p className="font-bold text-ink break-words">{snapshot.title}</p>
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-ink-muted">
            {snapshot.description || "No description."}
          </p>
        </div>
        <p>
          The bot can act on the computer it runs on. It is told not to merge, deploy, delete or change
          settings, but nothing enforces that. Read the ticket first, and make sure it holds no passwords or
          keys.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={isSending} onClick={onSend}>
            {isSending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>Send to the bot</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
