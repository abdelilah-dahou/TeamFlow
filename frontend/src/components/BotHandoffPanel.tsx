"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { apiErrorDetail, apiFetch } from "@/lib/api";

interface BotHandoff {
  can_send: boolean;
  bot: string | null;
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

interface BotHandoffPanelProps {
  taskId: number;
  agentName: string;
  /** An answer arrives as a comment, so a new count reloads the handoff's status. */
  commentCount: number;
  /** Reloads the pinned content hash if the ticket is edited while the drawer is open. */
  ticketTitle?: string;
  ticketDescription?: string;
}

/** Sends a ticket to its bot through the relay. Shows nothing where the feature is off. */
export function BotHandoffPanel({
  taskId,
  agentName,
  commentCount,
  ticketTitle = "",
  ticketDescription = "",
}: BotHandoffPanelProps) {
  const queryClient = useQueryClient();
  const [confirmed, setConfirmed] = useState<ConfirmedSnapshot | null>(null);
  const queryKey = ["bot-handoff", taskId, commentCount, ticketTitle, ticketDescription];
  const path = `/agents/bots/${taskId}/`;
  const { data } = useQuery({
    queryKey,
    queryFn: () => apiFetch<BotHandoff>(path),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (ACTIVE.includes(query.state.data?.handoff?.status ?? "") ? 10_000 : false),
  });

  const send = useMutation({
    mutationFn: (contentHash: string) =>
      apiFetch<BotHandoff>(path, { method: "POST", body: { content_hash: contentHash } }),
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

  if (!data || (!data.can_send && !data.handoff)) return null;
  const { can_send: canSend, handoff } = data;
  const active = handoff !== null && ACTIVE.includes(handoff.status);

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs text-slate-600 dark:text-slate-300">
      <div className="min-w-0" aria-live="polite">
        {handoff ? (
          <p>
            <span className="font-bold">{handoff.agent_name}</span> {STATUS_TEXT[handoff.status]} {handoff.error}
          </p>
        ) : (
          <p>{agentName} can also work on this as a bot on its own computer.</p>
        )}
      </div>

      {canSend && !active && (
        <Button
          size="sm"
          variant="secondary"
          disabled={send.isPending}
          onClick={() =>
            setConfirmed({
              contentHash: data.content_hash,
              title: data.ticket.title,
              description: data.ticket.description,
              bot: data.bot,
            })
          }
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{handoff ? "Send again" : "Send to the bot"}</span>
        </Button>
      )}

      {confirmed && (
        <Modal
          isOpen
          onClose={() => setConfirmed(null)}
          title={`Send this ticket to ${agentName}?`}
          maxWidth="md"
        >
          <div className="space-y-4 text-xs leading-relaxed">
            <p>
              The bot{confirmed.bot ? ` (${confirmed.bot})` : ""} gets the exact title and description shown below.
              Comments stay in TeamFlow. Its answer comes back as a comment for you to review.
            </p>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-1.5">
              <p className="font-bold text-slate-900 dark:text-white break-words">{confirmed.title}</p>
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">
                {confirmed.description || "No description."}
              </p>
            </div>
            <p>
              The bot can act on the computer it runs on. It is told not to merge, deploy, delete or change
              settings, but nothing enforces that. Read the ticket first, and make sure it holds no passwords or
              keys.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmed(null)}>Cancel</Button>
              <Button disabled={send.isPending} onClick={() => send.mutate(confirmed.contentHash)}>
                {send.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Send to the bot</span>
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
