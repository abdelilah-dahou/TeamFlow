"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { apiErrorDetail, apiFetch } from "@/lib/api";

interface GitHubHandoff {
  can_send: boolean;
  handoff: {
    agent_name: string;
    issue_url: string;
    status: "waiting" | "answered" | "expired";
    ignored_comments: number;
  } | null;
}

const STATUS_TEXT = {
  waiting: "is working on GitHub. Its answer will appear in the comments.",
  answered: "answered on GitHub. The answer is in the comments.",
  expired: "did not answer on GitHub within 24 hours.",
};

interface GitHubHandoffPanelProps {
  taskId: number;
  agentName: string;
  /** An answer arrives as a comment, so a new count reloads the handoff's status. */
  commentCount: number;
}

/** Sends a ticket to its bot as a GitHub issue. Shows nothing where the feature is off. */
export function GitHubHandoffPanel({ taskId, agentName, commentCount }: GitHubHandoffPanelProps) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const queryKey = ["github-handoff", taskId, commentCount];
  const path = `/agents/github/${taskId}/`;
  const { data } = useQuery({
    queryKey,
    queryFn: () => apiFetch<GitHubHandoff>(path),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.handoff?.status === "waiting" ? 30_000 : false),
  });

  const act = useMutation({
    mutationFn: (action: "send" | "check") =>
      apiFetch<GitHubHandoff>(action === "send" ? path : `${path}check/`, { method: "POST" }),
    onSuccess: (updated, action) => {
      queryClient.setQueryData(queryKey, updated);
      if (action === "send") toast.success(`The ticket was sent to ${agentName} on GitHub`);
      else if (updated.handoff?.status === "waiting") toast.info("No answer yet");
    },
    onError: (err) => {
      toast.error(apiErrorDetail(err, "GitHub could not be reached."));
    },
    onSettled: () => setConfirming(false),
  });

  if (!data || (!data.can_send && !data.handoff)) return null;
  const { can_send: canSend, handoff } = data;
  const waiting = handoff?.status === "waiting";

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs text-slate-600 dark:text-slate-300">
      <div className="min-w-0">
        {handoff ? (
          <p>
            <span className="font-bold">{handoff.agent_name}</span> {STATUS_TEXT[handoff.status]}{" "}
            <a
              href={handoff.issue_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Open the issue
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
        ) : (
          <p>{agentName} can also work on this from GitHub.</p>
        )}
        {handoff && handoff.ignored_comments > 0 && (
          <p className="mt-1 text-[11px]">
            Comments ignored because they came from another account: {handoff.ignored_comments}
          </p>
        )}
      </div>

      {canSend && (
        <Button
          size="sm"
          variant="secondary"
          disabled={act.isPending}
          onClick={() => (waiting ? act.mutate("check") : setConfirming(true))}
        >
          {waiting ? (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{waiting ? "Check for an answer" : "Send to GitHub"}</span>
        </Button>
      )}

      {confirming && (
        <Modal
          isOpen
          onClose={() => setConfirming(false)}
          title={`Send this ticket to ${agentName}?`}
          maxWidth="md"
        >
          <div className="space-y-4 text-xs leading-relaxed">
            <p>
              This opens an issue in the bots&apos; private GitHub repository with the ticket&apos;s title and
              description. Comments stay in TeamFlow.
            </p>
            <p>
              The bot can act on the computer it runs on. Read the ticket first, and make sure it holds no
              passwords or keys.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
              <Button disabled={act.isPending} onClick={() => act.mutate("send")}>
                {act.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Send to GitHub</span>
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
