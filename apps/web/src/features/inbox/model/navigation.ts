import type { InboxCandidate } from "./types";

/**
 * 현재 후보를 처리한 뒤 이어서 볼 후보. 같은 제출 안의 다음 후보를 우선하고,
 * 마지막이면 앞쪽의 남은 후보를 본다. 더 볼 후보가 없으면 null.
 */
export function nextCandidateId(candidates: readonly InboxCandidate[], currentId: string): string | null {
  const index = candidates.findIndex((c) => c.candidateId === currentId);
  const others = candidates.filter((c) => c.candidateId !== currentId);
  if (others.length === 0) return null;
  const after = candidates.slice(index + 1).find((c) => c.candidateId !== currentId);
  return (after ?? others[0])?.candidateId ?? null;
}
