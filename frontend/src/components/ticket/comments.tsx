import { AtSign } from "lucide-react";
import { GenerativeMessageRenderer } from "@/components/generative";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Comment } from "@/lib/types";
import { AgentTypeBadge, Avatar, dayAndTime } from "@/lib/ui";

/** What people and agents wrote on a ticket, oldest first. */
export function CommentList({ comments }: { comments: Comment[] }) {
  if (comments.length === 0) {
    return <p className="text-sm text-ink-muted">No comments yet. Write the first one below.</p>;
  }
  return (
    <ul className="space-y-5">
      {comments.map((comment) => {
        const author = comment.author_detail;
        const isAi = Boolean(author?.is_ai_agent);
        const name = author?.name || "Somebody who left";
        return (
          <li key={comment.id} className="flex gap-3">
            <Avatar name={name} email={author?.email} size={32} isAi={isAi} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs">
                <span className="font-semibold text-ink">{name}</span>
                {isAi && <AgentTypeBadge isAi />}
                {comment.body.includes("➔ @") && <span className="text-caption text-ink-muted">hands over to another agent</span>}
                <time className="text-caption text-ink-muted">{dayAndTime(comment.created_at)}</time>
              </div>
              <div className="mt-1 break-words">
                <GenerativeMessageRenderer content={comment.body} writtenByAgent={isAi} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const AGENT_TAGS = ["@pm", "@tech_lead", "@backend", "@frontend", "@qa", "@devops", "@designer", "@seo", "@all"];

interface PromptBoxProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  isPosting: boolean;
}

/** Writes a comment. Naming an agent in it makes that agent answer. */
export function PromptBox({ value, onChange, onSubmit, isPosting }: PromptBoxProps) {
  return (
    <form onSubmit={onSubmit} className="border-t border-line pt-4">
      <div className="flex gap-2">
        <Input
          aria-label="Comment"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Prompt an agent, or write to the team"
          className="min-w-0 flex-1"
        />
        <Button type="submit" isLoading={isPosting}>
          {isPosting ? "Sending…" : "Prompt / send"}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Name an agent">
        <span className="mr-1 inline-flex items-center gap-1 text-caption text-ink-muted">
          <AtSign className="h-3.5 w-3.5" aria-hidden="true" />
          Name an agent and it answers:
        </span>
        {AGENT_TAGS.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => onChange(value ? `${value} ${tag} ` : `${tag} `)}
            className="cursor-pointer rounded-sm border border-line px-1.5 py-0.5 text-caption text-ink-muted hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11 pointer-coarse:px-3"
          >
            {tag}
          </button>
        ))}
      </div>
    </form>
  );
}
