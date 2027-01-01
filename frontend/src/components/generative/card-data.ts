import type { DeploymentCardData } from "./DeploymentStatusCard";
import type { PullRequestData } from "./PullRequestCard";
import type { ValidationContractData } from "./ValidationContractCard";

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 2000) : undefined);
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const flag = (value: unknown) => (typeof value === "boolean" ? value : undefined);
const oneOf = <T extends string>(allowed: readonly T[], value: unknown) => allowed.find((one) => one === value);

/** Every entry as `read` returns it, or null when one of them is not what it should be. */
function list<T>(value: unknown, read: (entry: Fields) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const entries = value.map((entry) => (isFields(entry) ? read(entry) : null));
  return entries.includes(null) ? null : (entries as T[]);
}

// Each reader returns only the fields its card knows, with the right types, or null: then there is no card.

export function readValidation(raw: unknown): ValidationContractData | null {
  if (!isFields(raw)) return null;
  const qa_status = oneOf(["passed", "rejected", "pending"] as const, raw.qa_status);
  const items = list(raw.items, (item) => {
    const [id, label, passed] = [text(item.id), text(item.label), flag(item.passed)];
    if (id === undefined || label === undefined || passed === undefined) return null;
    const category = oneOf(["security", "functionality", "accessibility", "performance"] as const, item.category);
    return { id, label, passed, category, blocker: flag(item.blocker), notes: text(item.notes) };
  });
  if (!qa_status || !items) return null;
  return {
    qa_status,
    items,
    title: text(raw.title),
    summary: text(raw.summary),
    qa_agent_name: text(raw.qa_agent_name),
    automated_tests_total: number(raw.automated_tests_total),
    automated_tests_passed: number(raw.automated_tests_passed),
    coverage_percentage: number(raw.coverage_percentage),
  };
}

export function readPullRequest(raw: unknown): PullRequestData | null {
  if (!isFields(raw)) return null;
  const status = oneOf(["open", "merged", "closed", "draft"] as const, raw.status);
  const title = text(raw.title);
  if (!status || title === undefined) return null;
  return {
    status,
    title,
    pr_url: text(raw.pr_url),
    pr_number: number(raw.pr_number),
    branch: text(raw.branch),
    target_branch: text(raw.target_branch),
    author_name: text(raw.author_name),
    author_role: text(raw.author_role),
    additions: number(raw.additions),
    deletions: number(raw.deletions),
    changed_files_count: number(raw.changed_files_count),
    can_merge: flag(raw.can_merge),
  };
}

export function readDeployment(raw: unknown): DeploymentCardData | null {
  if (!isFields(raw)) return null;
  const environment = oneOf(["production", "staging", "preview"] as const, raw.environment);
  const status = oneOf(["deployed", "deploying", "failed", "rolled_back"] as const, raw.status);
  const version = text(raw.version);
  const stages = list(raw.stages ?? [], (stage) => {
    const [name, state] = [text(stage.name), oneOf(["pending", "running", "success", "failed"] as const, stage.status)];
    return name === undefined || !state ? null : { name, status: state, duration_seconds: number(stage.duration_seconds) };
  });
  if (!environment || !status || version === undefined || !stages) return null;
  return {
    environment,
    status,
    version,
    stages,
    id: number(raw.id),
    commit_hash: text(raw.commit_hash),
    commit_message: text(raw.commit_message),
    deployed_url: text(raw.deployed_url),
    can_rollback: flag(raw.can_rollback),
  };
}

/** The first card of this kind written into a text, or null. */
export function cardInText(content: string, kind: "validation" | "pr" | "deployment"): unknown {
  const block = new RegExp("```json:teamflow-" + kind + "\\s*([\\s\\S]*?)\\s*```").exec(content);
  if (!block) return null;
  try {
    return JSON.parse(block[1]);
  } catch {
    return null;
  }
}
