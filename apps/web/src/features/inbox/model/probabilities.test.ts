import { describe, expect, it } from "vitest";
import { candidateType, missingTypes, needsTypeCheck, rankedTypes, uncertainTypes } from "./probabilities";

describe("candidate classification", () => {
  const selected = { type: "problem", suggestion: { type: "question", uncertain: true } } as const;
  const predicted = { type: null, suggestion: { type: "decision", uncertain: false } } as const;
  const empty = { type: null, suggestion: null };

  it("uses manual choices before model results", () => {
    expect(candidateType(selected)).toBe("problem");
    expect(candidateType(predicted)).toBe("decision");
    expect(candidateType(empty)).toBeNull();
  });
  it("does not show missing or invalid recommendations", () => {
    expect(rankedTypes(null)).toEqual([]);
    expect(rankedTypes({ result: 0, question: -1, decision: 2 })).toEqual([]);
  });
  it("puts the service recommendation first when scores are close", () => {
    const scores = { proposal: 0.442, evidence: 0.12, decision: 0.438 };
    expect(rankedTypes(scores, "decision").map(entry => entry.type)).toEqual(["decision", "proposal", "evidence"]);
    expect(rankedTypes(scores).map(entry => entry.type)).toEqual(["proposal", "decision", "evidence"]);
  });
  it("asks for a type check only until the user chooses a type", () => {
    const uncertain = { type: null, suggestion: { type: "decision", uncertain: true } } as const;
    expect(needsTypeCheck(uncertain)).toBe(true);
    expect(needsTypeCheck({ ...uncertain, type: "proposal" })).toBe(false);
    expect(needsTypeCheck(predicted)).toBe(false);
    expect(needsTypeCheck(empty)).toBe(false);
  });
  it("counts uncertain candidates so a confident submission registers without a dialog", () => {
    const uncertain = { type: null, suggestion: { type: "decision", uncertain: true } } as const;
    expect(uncertainTypes([{ candidates: [predicted, selected] }])).toBe(0);
    expect(uncertainTypes([{ candidates: [uncertain, predicted] }, { candidates: [uncertain] }])).toBe(2);
  });
  it("counts untyped candidates across the exact selection", () => {
    expect(missingTypes([{ candidates: [selected, predicted] }])).toBe(0);
    expect(missingTypes([{ candidates: [empty, selected] }, { candidates: [empty] }])).toBe(2);
    expect(missingTypes([{ candidates: [{ ...empty, type: "evidence" }] }])).toBe(0);
  });
});
