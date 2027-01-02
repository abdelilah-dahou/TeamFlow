import { BrandMark } from "@/components/Wordmark";
import { cn } from "@/lib/utils";

const STAGES = [
  { name: "To do", text: "Somebody writes down what is needed." },
  { name: "In progress", text: "A person or an AI agent takes it on." },
  { name: "In review", text: "The change is read before it counts." },
  { name: "QA", text: "It is tried out. If it fails, it goes back with the reason." },
  { name: "Done", text: "The ticket keeps its comments and its history." },
];

/** The way of a ticket, with TeamFlow's red square moving along it once when the page opens. */
export function FlowStory({ className }: { className?: string }) {
  return (
    <ol className={cn("relative", className)}>
      <li aria-hidden="true" className="absolute bottom-3 left-[5px] top-3 z-10 w-0.5 list-none bg-line-strong/60">
        <span className="absolute inset-y-0 left-1/2 z-10 animate-travel">
          <BrandMark className="absolute left-0 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2" />
        </span>
      </li>
      {STAGES.map(({ name, text }) => (
        <li key={name} className="relative pb-6 pl-9 last:pb-0">
          <span className="absolute left-0 top-1.5 h-3 w-3 rounded-full border-2 border-line-strong bg-surface-raised" aria-hidden="true" />
          <span className="block font-display text-base font-bold leading-6 text-ink">{name}</span>
          <span className="block text-sm text-ink-muted">{text}</span>
        </li>
      ))}
    </ol>
  );
}
