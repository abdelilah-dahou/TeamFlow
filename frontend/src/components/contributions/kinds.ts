import { CircleCheck, GitCommitHorizontal, GitPullRequest, MessageSquare, Rocket, ShieldCheck, type LucideIcon } from "lucide-react";
import type { ContributionKind } from "@/lib/contributions";

export const KINDS: Record<ContributionKind, { one: string; many: string; icon: LucideIcon }> = {
  commit: { one: "Commit", many: "Commits", icon: GitCommitHorizontal },
  pull_request: { one: "Pull request", many: "Pull requests", icon: GitPullRequest },
  review: { one: "QA check", many: "QA checks", icon: ShieldCheck },
  comment: { one: "Answer", many: "Answers", icon: MessageSquare },
  ticket_completed: { one: "Finished ticket", many: "Finished tickets", icon: CircleCheck },
  deployment: { one: "Deployment", many: "Deployments", icon: Rocket },
};

export const KIND_KEYS = Object.keys(KINDS) as ContributionKind[];

export const contributions = (count: number) => `${count || "No"} contribution${count === 1 ? "" : "s"}`;
