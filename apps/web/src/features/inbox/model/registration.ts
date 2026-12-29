import { documentLinkLimit } from "@/features/links/model/limit";
import { uncertainTypes } from "./probabilities";
import type { BatchResult, InboxSubmission } from "./types";

export function oversizedCandidates(submissions: InboxSubmission[]) {
  return submissions.flatMap(s => s.candidates.flatMap(c =>
    c.maxPendingLinks && c.maxPendingLinks > documentLinkLimit
      ? [{ id: c.candidateId, title: c.title, count: c.maxPendingLinks }]
      : [],
  ));
}

export function needsBatchConfirmation(submission: InboxSubmission) {
  return uncertainTypes([submission]) > 0 || oversizedCandidates([submission]).length > 0;
}

export type RegistrationNotice = {
  count: number; href: string; recent?: string[];
  /** 되돌릴 수 있는 일괄 등록. 후보를 하나씩 등록했으면 없다. */
  registrationIds?: string[];
};

export function repositoryCounts(submissions: InboxSubmission[]) {
  const counts = new Map<string, { id: string; name: string; count: number }>();
  for (const { repositoryId: id, repositoryName: name, candidateCount } of submissions) {
    counts.set(id, { id, name, count: (counts.get(id)?.count ?? 0) + candidateCount });
  }
  return [...counts.values()];
}

export function singleNotice(documentId: string): RegistrationNotice {
  return { count: 1, href: "/documents/" + documentId };
}

// 필터가 걸린 전역 검토함은 제출별로 등록하므로 성공한 응답들을 합산한다.
export function batchNotice(results: BatchResult[]): RegistrationNotice | null {
  const first = results[0];
  if (!first) return null;
  const count = results.reduce((sum, r) => sum + r.newDocuments + r.revisions, 0);
  if (!count) return null;
  const registrationIds = results.map(r => r.registrationId);
  if (count === 1 && first.documents[0]) return { ...singleNotice(first.documents[0].documentId), registrationIds };
  const repository = first.repositoryId;
  if (repository && results.every(r => r.repositoryId === repository)) {
    const recent = results.flatMap(result => result.documents.map(doc => doc.documentId));
    return { count, href: "/repositories/" + repository + "?panel=documents", recent, registrationIds };
  }
  return { count, href: "/documents?sort=updated&order=desc", registrationIds };
}
