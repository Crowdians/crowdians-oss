import { describe, expect, it } from "vitest";
import { mergeDecision } from "./decision";
import { candidateType } from "./probabilities";
import type { InboxCandidate } from "./types";

const candidate: InboxCandidate = {
  candidateId: "draft", version: 2, title: "Draft", type: null, agent: "unknown",
  status: "reviewing", decisionStatus: "pending", probabilities: null, suggestion: null, isRevision: false,
};
const done: InboxCandidate = {
  ...candidate, decisionStatus: "done", probabilities: { decision: 0.8, question: 0.2 },
  suggestion: { type: "decision", uncertain: false },
};

describe("classification updates", () => {
  it("applies the service recommendation without changing the candidate version", () => {
    const result = mergeDecision(candidate, done);
    expect(candidateType(result)).toBe("decision");
    expect(result.version).toBe(candidate.version);
  });
  it("preserves a manual choice and existing content", () => {
    const result = mergeDecision({ ...candidate, type: "question" as const, title: "Edited" }, done);
    expect(candidateType(result)).toBe("question");
    expect(result.title).toBe("Edited");
    expect(result.probabilities).toEqual(done.probabilities);
  });
  it("ignores unrelated and stale updates", () => {
    expect(mergeDecision(candidate, { ...done, version: 1 })).toBe(candidate);
    expect(mergeDecision(candidate, { ...done, candidateId: "other" })).toBe(candidate);
    expect(mergeDecision(done, candidate)).toBe(done);
  });
  it.each(["none", "failed"] as const)("stops pending without selecting a type for %s", decisionStatus => {
    const result = mergeDecision(candidate, { ...candidate, decisionStatus });
    expect(result.decisionStatus).toBe(decisionStatus);
    expect(candidateType(result)).toBeNull();
  });
});
