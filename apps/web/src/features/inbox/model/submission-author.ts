import { authorKey } from "@/components/ui/Author/model";
import type { Authorship } from "@/lib/authorship";
import type { InboxSubmission } from "./types";

/** 후보 작성자가 제출 작성자와 같으면 행마다 되풀이하지 않는다. */
export function sameAuthor(a: Authorship, b: Authorship) {
  return authorKey(a.agent, a.mcpClient) === authorKey(b.agent, b.mcpClient) && a.mcpClient?.name === b.mcpClient?.name;
}

// 제출 당시의 대표 작성자와 검토 중인 최신 수정본의 작성자는 다를 수 있다.
export function withCurrentAuthor(submission: InboxSubmission): InboxSubmission {
  const { candidates } = submission;
  const first = candidates[0];
  if (submission.source !== "cli" || !first) return submission;
  const authors = new Set(candidates.map(candidate => authorKey(candidate.agent)));
  if (authors.size === 1) return { ...submission, agent: first.agent };
  authors.delete("unknown");
  return {
    ...submission,
    agent: authors.size > 1 ? "mixed" : "unknown",
  };
}
