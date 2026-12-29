import type { InboxCandidate } from "./types";

type Decision = Pick<InboxCandidate, "candidateId" | "version" | "decisionStatus" | "probabilities" | "suggestion">;

// 분류는 버전을 올리지 않는다. 재조회가 유형 저장이나 본문 편집을 덮어쓰지 않도록 결과만 합친다.
export function mergeDecision<T extends Decision>(current: T, next: Decision): T {
  if (current.candidateId !== next.candidateId || current.version !== next.version ||
      current.decisionStatus !== "pending" || next.decisionStatus === "pending") return current;
  return { ...current, decisionStatus: next.decisionStatus, probabilities: next.probabilities, suggestion: next.suggestion };
}

export const DECISION_WAIT_MS = 10_000;
export const DECISION_INTERVAL_MS = 2_000;
