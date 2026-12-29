import type { DocumentType, Probabilities, InboxCandidate } from "./types";

export const ALL_TYPES: DocumentType[] = ["decision", "proposal", "evidence", "problem", "question", "result"];

/** 추천 유형을 맨 앞에 두고 나머지는 확률이 높은 순 (확률이 0인 유형은 제외). */
export function rankedTypes(probabilities: Probabilities | null, suggested?: DocumentType): { type: DocumentType; probability: number }[] {
  return Object.entries(probabilities ?? {})
    .map(([type, probability]) => ({ type: type as DocumentType, probability: probability ?? 0 }))
    .filter((entry) => ALL_TYPES.includes(entry.type) && entry.probability > 0 && entry.probability <= 1)
    .sort((a, b) => Number(b.type === suggested) - Number(a.type === suggested) || b.probability - a.probability);
}

type TypeSource = Pick<InboxCandidate, "type" | "suggestion">;

export function candidateType(candidate: TypeSource) {
  return candidate.type ?? candidate.suggestion?.type ?? null;
}

/** 추천이 확실하지 않고 사용자가 아직 유형을 고르지 않은 후보. */
export function needsTypeCheck(candidate: TypeSource) {
  return !candidate.type && !!candidate.suggestion?.uncertain;
}

export function missingTypes(submissions: { candidates: TypeSource[] }[]) {
  return submissions.reduce((total, s) => total + s.candidates.filter(c => !candidateType(c)).length, 0);
}

export function uncertainTypes(submissions: { candidates: TypeSource[] }[]) {
  return submissions.reduce((total, s) => total + s.candidates.filter(needsTypeCheck).length, 0);
}
