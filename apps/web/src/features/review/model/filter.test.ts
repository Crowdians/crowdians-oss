import { expect, it } from "vitest";
import { withCurrentAuthor } from "@/features/inbox/model/submission-author";
import type { InboxSubmission } from "@/features/inbox/model/types";
import { applyFilters } from "./filter";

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
