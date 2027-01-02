import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface CommentBoxProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  isPosting: boolean;
}

/** A comment for people. Where the built-in agents work, the ticket shows the box that can prompt them instead. */
export function CommentBox({ value, onChange, onSubmit, isPosting }: CommentBoxProps) {
  return (
    <form onSubmit={onSubmit} className="flex gap-2 border-t border-line pt-3">
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Comment"
        placeholder="Write a comment"
        className={cn(fieldClasses, "flex-1")}
      />
      <Button type="submit" disabled={isPosting || !value.trim()} className="shrink-0">
        {isPosting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>Comment</span>
      </Button>
    </form>
  );
}
