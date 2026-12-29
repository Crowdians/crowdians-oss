import { authorKey, type AuthorFilterValue } from "@/components/ui/Author/model";
import type { InboxSubmission } from "@/features/inbox/model/types";

export type ReviewSortKey = "created" | "candidates";
export type ReviewFilters = { q: string; sort: ReviewSortKey; agent: AuthorFilterValue };

export const candidateTotal = (items: InboxSubmission[]) => items.reduce((n, s) => n + s.candidateCount, 0);

export function applyFilters(items: InboxSubmission[], { q, sort, agent }: ReviewFilters): InboxSubmission[] {
  const needle = q.trim().toLowerCase();
  const filtered = items.filter((s) => {
    const matchesAuthor = !agent || (s.source === "cli" && s.candidates.length
      ? s.candidates.some(candidate => authorKey(candidate.agent, candidate.mcpClient) === agent)
      : authorKey(s.agent, s.mcpClient) === agent);
    return matchesAuthor && `${s.title} ${s.repositoryName}`.toLowerCase().includes(needle);
  });
  return [...filtered].sort((a, b) => (sort === "candidates" ? b.candidateCount - a.candidateCount || Date.parse(b.submittedAt) - Date.parse(a.submittedAt) : Date.parse(b.submittedAt) - Date.parse(a.submittedAt)));
}
