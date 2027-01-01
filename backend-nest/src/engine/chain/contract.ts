import type { VerificationResult } from '../verification/result.js';

/** One sentence of the definition of done, written before any code. */
export interface Clause {
  id: string;
  category: string;
  assertion: string;
  status: 'PENDING' | 'PASSED' | 'FAILED' | 'MANUAL_REVIEW';
  validator: string;
  evidence?: string;
  verified_at?: string;
}

/** The only clause a program can decide: whether everything that was tested is on the ticket's branch. */
const ON_BRANCH = 'VC-4';

export function newContract(title: string): Clause[] {
  const clauses = [
    ['API Contract & Schema Invariants', `REST endpoints for '${title.trim()}' return valid JSON with appropriate HTTP status codes (200/201/400).`],
    ['Domain Invariants & Boundary Handling', 'Handles edge conditions, missing parameters, and empty state payloads gracefully without unhandled exceptions.'],
    ['UI/UX & Client State', 'Client component renders cleanly with responsive design, loading states, and feedback toasts.'],
    ['Isolation & Git Integrity', 'All source code is committed to dedicated workspace branch with author signature and zero host leakage.'],
    ['Holistic Quality & Test Coverage', 'Automated integration test suite validates all assertions with code coverage >= 95.0%.'],
  ];
  return clauses.map(([category, assertion], index) => ({
    id: `VC-${index + 1}`, category, assertion, status: 'PENDING', validator: 'QA Specialist (AI)',
  }));
}

/** Where the ticket's branch stands when QA reports. */
export interface BranchState {
  branch: string;
  tested: string;
  /** The newest commit of the branch, or why it could not be read. */
  head: { sha: string | null } | { problem: string };
}

function branchClause({ branch, tested, head }: BranchState): Pick<Clause, 'status' | 'evidence'> {
  const failed = (evidence: string) => ({ status: 'FAILED' as const, evidence });
  if ('problem' in head) return failed(`The branch \`${branch}\` could not be read: ${head.problem}`);
  if (!tested || !head.sha) return failed(`There is no commit of this run on the branch \`${branch}\`.`);
  if (head.sha !== tested) return failed(`The newest commit of \`${branch}\` is \`${head.sha.slice(0, 7)}\`, but \`${tested.slice(0, 7)}\` was tested.`);
  return { status: 'PASSED', evidence: `The tested commit \`${tested.slice(0, 7)}\` is the newest one of the branch \`${branch}\` on GitHub.` };
}

export interface CheckedContract {
  clauses: Clause[];
  passed: number;
  automated: number;
  manual: number;
  /** In percent, of the clauses a program can decide. */
  score: number;
}

/** What is known after the tests. A green test run does not prove a sentence, so most need a person. */
export function checkContract(
  contract: readonly Clause[],
  { steps, executor }: VerificationResult,
  { reason, branch, now, clean }: { reason: string; branch: BranchState; now: Date; clean: (text: string) => string },
): CheckedContract {
  const ran = steps.map(({ name, conclusion }) => `\`${clean(name)}\` (${conclusion}) in \`.\``).join('; ');
  const evidence = `${ran || reason || `executor: ${executor}`}; whether this establishes the assertion needs a human.`;
  const verified_at = `${now.toISOString().slice(0, 19).replace('T', ' ')}Z`;
  const clauses = contract.map((clause): Clause => ({
    ...clause, ...(clause.id === ON_BRANCH ? branchClause(branch) : { status: 'MANUAL_REVIEW', evidence }), verified_at,
  }));
  const count = (status: Clause['status']) => clauses.filter((clause) => clause.status === status).length;
  const [passed, manual] = [count('PASSED'), count('MANUAL_REVIEW')];
  const automated = clauses.length - manual;
  return { clauses, passed, automated, manual, score: automated ? Math.round((passed / automated) * 1000) / 10 : 0 };
}
