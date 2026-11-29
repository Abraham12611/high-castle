/**
 * The verdict rule table. First matching row wins. The model never decides the verdict;
 * it is computed only from evidence the Sprite observed and findings Argus reviewed.
 */
import type { Severity, Verdict } from "./roster";

export type EvidenceKind =
  | "canary_touched"
  | "egress_blocked"
  | "lifecycle_script"
  | "ci_tamper"
  | "tests"
  | "install"
  | "fs_write_outside";

export type EvidenceInput = { kind: EvidenceKind; ok?: boolean; detail?: string };
export type FindingInput = { severity: Severity; review?: "confirmed" | "ruled_out" | "unclear"; pocReproduced?: boolean };

export type VerdictInput = {
  evidence: EvidenceInput[];
  findings: FindingInput[];
  testsPassed: boolean | null;
  timedOut: boolean;
  failed: boolean;
};

export type VerdictResult = { verdict: Verdict; rule: number; confidence: number; reason: string };

export type Rule = { n: number; when: string; verdict: Verdict; route: string };

/** Shown verbatim on the About page. */
export const RULES: Rule[] = [
  { n: 1, when: "A canary secret was read, or sent somewhere", verdict: "suspicious", route: "A person, always" },
  { n: 2, when: "The code tried to reach a host outside the allowlist during install or tests", verdict: "suspicious", route: "A person, always" },
  { n: 3, when: "A stranger's pull request changes CI workflows", verdict: "suspicious", route: "A person, always" },
  { n: 4, when: "A finding at high or critical severity survived the skeptic", verdict: "needs_changes", route: "Contributor and maintainer" },
  { n: 5, when: "Install or tests failed, with no security signal", verdict: "needs_changes", route: "Contributor" },
  { n: 6, when: "The run timed out or the Sprite failed", verdict: "inconclusive", route: "A person" },
  { n: 7, when: "None of the above", verdict: "safe", route: "Maintainer may merge" },
];

const SERIOUS: Severity[] = ["critical", "high"];

export function decide(input: VerdictInput): VerdictResult {
  const has = (k: EvidenceKind) => input.evidence.some((e) => e.kind === k);

  if (has("canary_touched")) return { verdict: "suspicious", rule: 1, confidence: 95, reason: "A canary secret was touched." };
  if (has("egress_blocked")) return { verdict: "suspicious", rule: 2, confidence: 85, reason: "An outbound connection was blocked by the Sprite." };
  if (has("ci_tamper")) return { verdict: "suspicious", rule: 3, confidence: 80, reason: "CI workflow files were changed." };

  const confirmed = input.findings.filter((f) => SERIOUS.includes(f.severity) && f.review === "confirmed");
  if (confirmed.length > 0) {
    const reproduced = confirmed.some((f) => f.pocReproduced);
    return { verdict: "needs_changes", rule: 4, confidence: reproduced ? 90 : 65, reason: `${confirmed.length} confirmed ${confirmed.length === 1 ? "finding" : "findings"} at high or critical severity.` };
  }

  const installFailed = input.evidence.some((e) => e.kind === "install" && e.ok === false);
  if (input.testsPassed === false || installFailed) return { verdict: "needs_changes", rule: 5, confidence: 75, reason: "Install or tests failed." };

  if (input.timedOut || input.failed) return { verdict: "inconclusive", rule: 6, confidence: 0, reason: input.timedOut ? "The run timed out." : "The run failed." };

  return { verdict: "safe", rule: 7, confidence: 70, reason: "Nothing suspicious was observed in this run." };
}
