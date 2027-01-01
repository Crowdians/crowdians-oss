import { expect, it } from "vitest";
import { withCurrentAuthor } from "@/features/inbox/model/submission-author";
import type { InboxSubmission } from "@/features/inbox/model/types";
import { applyFilters, candidateTotal, groupByRepository } from "./filter";

it("matches each candidate author without treating a known mixed group as unknown", () => {
  const group = (...agents: string[]) => withCurrentAuthor({
    source: "cli", candidates: agents.map(agent => ({ agent })),
  } as InboxSubmission);
  const mixed = group("claude-code", "codex", "codex");
  const partial = group("unknown", "codex");
  const single = group("codex", "codex");
  expect([mixed.agent, partial.agent, single.agent]).toEqual(["mixed", "unknown", "codex"]);
  const items = [mixed, partial, single];
  const options = { q: "", sort: "created" } as const;
  expect(applyFilters(items, { ...options, agent: "codex" })).toEqual(items);
  expect(applyFilters(items, { ...options, agent: "claude-code" })).toEqual([mixed]);
  expect(applyFilters(items, { ...options, agent: "unknown" })).toEqual([partial]);
});

it("groups sorted submissions by repository ID and counts only matching submissions", () => {
  const item = (repositoryId: string, title: string, candidateCount: number, submittedAt: string) =>
    ({ repositoryId, repositoryName: "Same name", title, candidateCount, submittedAt } as InboxSubmission);
  const latest = item("a", "First", 1, "2026-12-03");
  const other = item("b", "Other", 2, "2026-12-02");
  const largest = item("a", "Last", 3, "2026-12-01");
  const items = [other, latest, largest];
  const groups = groupByRepository(applyFilters(items, { q: "", sort: "created", agent: "" }));
  expect(groups.map(g => [g.id, candidateTotal(g.submissions)])).toEqual([["a", 4], ["b", 2]]);
  expect(groups[0]?.submissions).toEqual([latest, largest]);
  expect(groupByRepository(applyFilters(items, { q: "", sort: "candidates", agent: "" }))[0]?.submissions)
    .toEqual([largest, latest]);
  const matches = groupByRepository(applyFilters(items, { q: "last", sort: "created", agent: "" }));
  expect(matches.map(g => [g.id, candidateTotal(g.submissions)])).toEqual([["a", 3]]);
});
