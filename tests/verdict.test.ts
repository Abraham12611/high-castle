import { describe, expect, test } from "bun:test";
import { decide, type VerdictInput } from "../shared/verdict";

const base: VerdictInput = { evidence: [], findings: [], testsPassed: true, timedOut: false, failed: false };

describe("verdict rule table", () => {
  test("rule 1: canary touched beats everything", () => {
    const r = decide({ ...base, evidence: [{ kind: "egress_blocked" }, { kind: "canary_touched" }], findings: [{ severity: "critical", review: "confirmed" }] });
    expect([r.verdict, r.rule]).toEqual(["suspicious", 1]);
  });
  test("rule 2: blocked egress", () => {
    expect(decide({ ...base, evidence: [{ kind: "egress_blocked" }] }).rule).toBe(2);
  });
  test("rule 3: CI tamper", () => {
    expect(decide({ ...base, evidence: [{ kind: "ci_tamper" }] }).rule).toBe(3);
  });
  test("rule 4: confirmed high finding, confidence depends on PoC", () => {
    const a = decide({ ...base, findings: [{ severity: "high", review: "confirmed", pocReproduced: true }] });
    const b = decide({ ...base, findings: [{ severity: "high", review: "confirmed" }] });
    expect([a.verdict, a.rule, a.confidence, b.confidence]).toEqual(["needs_changes", 4, 90, 65]);
  });
  test("ruled-out or medium findings do not trigger rule 4", () => {
    expect(decide({ ...base, findings: [{ severity: "high", review: "ruled_out" }, { severity: "medium", review: "confirmed" }] }).rule).toBe(7);
  });
  test("rule 5: tests failed", () => {
    expect(decide({ ...base, testsPassed: false }).rule).toBe(5);
    expect(decide({ ...base, evidence: [{ kind: "install", ok: false }] }).rule).toBe(5);
  });
  test("rule 6: timeout or failure", () => {
    expect(decide({ ...base, testsPassed: null, timedOut: true }).verdict).toBe("inconclusive");
  });
  test("rule 7: safe", () => {
    expect(decide(base)).toMatchObject({ verdict: "safe", rule: 7 });
  });
});
