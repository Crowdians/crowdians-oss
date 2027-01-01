import { displayedAuthor, type AuthorFilterValue } from "@/components/ui/Author/model";
import type { InboxSubmission } from "@/features/inbox/model/types";

export type ReviewSortKey = "created" | "candidates";
export type ReviewFilters = { q: string; sort: ReviewSortKey; agent: AuthorFilterValue };

export const candidateTotal = (items: InboxSubmission[]) => items.reduce((n, s) => n + s.candidateCount, 0);

export function applyFilters(items: InboxSubmission[], { q, sort, agent }: ReviewFilters): InboxSubmission[] {
  const needle = q.trim().toLowerCase();
  const filtered = items.filter((s) => {
    const matchesAuthor = !agent || (s.source === "cli" && s.candidates.length
      ? s.candidates.some(candidate => displayedAuthor(candidate) === agent)
      : displayedAuthor(s) === agent);
    return matchesAuthor && `${s.title} ${s.repositoryName}`.toLowerCase().includes(needle);
  });
  return [...filtered].sort((a, b) => (sort === "candidates" ? b.candidateCount - a.candidateCount || Date.parse(b.submittedAt) - Date.parse(a.submittedAt) : Date.parse(b.submittedAt) - Date.parse(a.submittedAt)));
}

// 필터와 정렬을 먼저 적용하고, 첫 제출이 등장한 순서대로 저장소를 표시한다.
export function groupByRepository(shown: InboxSubmission[]) {
  const groups = new Map<string, { id: string; name: string; submissions: InboxSubmission[] }>();
  for (const submission of shown) {
    const { repositoryId: id, repositoryName: name } = submission;
    const group = groups.get(id);
    if (group) group.submissions.push(submission);
    else groups.set(id, { id, name, submissions: [submission] });
  }
  return [...groups.values()];
}
