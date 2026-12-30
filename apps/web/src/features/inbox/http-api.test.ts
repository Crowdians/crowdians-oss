import { expect, it, vi } from "vitest";
import { authorLabel } from "@/components/ui/Author/model";
import { translator } from "@/i18n/messages";
import { createInboxApi } from "./http-api";

const { get, post, patch } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/http/client", () => ({ browserClient: { get, post, patch } }));

it("reads batch link counts in both the list and the submission and limits consent to the requested IDs", async () => {
  const candidate = { candidate_id: "a", max_pending_links: 106, agent: "codex", source: "cli" };
  const submission = { submission_id: "s", commits: [], candidates: [candidate], candidate_count: 1 };
  get.mockResolvedValueOnce({ data: { items: [submission] } }).mockResolvedValueOnce({ data: submission });
  const api = createInboxApi();
  expect((await api.listSubmissions())[0]?.candidates[0]?.maxPendingLinks).toBe(106);
  expect((await api.getSubmission("s")).candidates[0]?.maxPendingLinks).toBe(106);

  post.mockResolvedValue({ data: { documents: [] } });
  const confirmedLinkCounts = { a: 106, b: 102 };
  await api.registerBatch({ submissionId: "s", repositoryId: "r", confirmedLinkCounts }, { a: 2 });
  expect(post).toHaveBeenLastCalledWith("/registrations", {
    submission_id: "s", repository_id: "r", versions: { a: 2 }, confirmed_link_counts: { a: 106 },
  });
  await api.registerBatch({ confirmedLinkCounts }, { a: 2, b: 4 });
  expect(post).toHaveBeenLastCalledWith("/registrations", { versions: { a: 2, b: 4 }, confirmed_link_counts: confirmedLinkCounts });
  await api.registerBatch({ confirmedLinkCounts }, { c: 3 });
  expect(post).toHaveBeenLastCalledWith("/registrations", { versions: { c: 3 } });
});

it("uses the current CLI revision author in the list, submission and candidate editor", async () => {
  const candidate = { candidate_id: "c", agent: "unknown", source: "cli" };
  const submission = { submission_id: "s", agent: "human", source: "cli", commits: [], candidates: [candidate], candidate_count: 1 };
  get.mockResolvedValueOnce({ data: { items: [submission] } })
    .mockResolvedValueOnce({ data: submission })
    .mockResolvedValueOnce({ data: candidate, headers: { etag: '"1"' } });
  const api = createInboxApi();
  const [row] = await api.listSubmissions();
  const detail = await api.getSubmission("s");
  const editor = await api.getCandidate("c");
  for (const item of [row, detail, detail.candidates[0], editor]) {
    if (!item) throw new Error("Missing submission or candidate");
    expect(authorLabel(item.agent, translator("ko"), item.mcpClient, item.source)).toBe("알 수 없음 (CLI)");
  }
});

it("keeps the original tool separate from the latest editor", async () => {
  const data = { agent: "human", source: "cli", original_author: { agent: "codex" } };
  get.mockResolvedValueOnce({ data, headers: { etag: '"2"' } });
  expect(await createInboxApi().getCandidate("a")).toMatchObject({
    agent: "codex", source: "cli", lastEditor: { agent: "human" },
  });
});

it("does not attribute a mixed CLI group to a single candidate", async () => {
  const candidates = ["human", "codex"].map(agent => ({ agent, source: "cli" }));
  get.mockResolvedValueOnce({ data: { agent: "human", source: "cli", commits: [], candidates } });
  const detail = await createInboxApi().getSubmission("s");
  expect(detail.agent).toBe("mixed");
  expect(detail.candidates.map(c => c.agent)).toEqual(["human", "codex"]);
});

it("maps the service recommendation and whether it needs a check", async () => {
  const candidate = (decision_choice: string | null, decision_warning: string | null) =>
    ({ agent: "codex", source: "cli", decision_status: decision_choice ? "done" : "failed", decision_choice, decision_warning });
  const candidates = [candidate("decision", "tie"), candidate("proposal", "low"), candidate("result", null), candidate(null, null)];
  get.mockResolvedValueOnce({ data: { agent: "codex", source: "cli", commits: [], candidates } });
  const detail = await createInboxApi().getSubmission("s");
  expect(detail.candidates.map(c => c.suggestion)).toEqual([
    { type: "decision", uncertain: true }, { type: "proposal", uncertain: true }, { type: "result", uncertain: false }, null,
  ]);
});

it("saves and clears the origin independently from the tool and editor", async () => {
  const api = createInboxApi();
  for (const originProvider of ["chatgpt", null] as const) {
    const data = { agent: "human", source: "cli", original_author: { agent: "codex" }, origin_provider: originProvider };
    patch.mockResolvedValueOnce({ data, headers: { etag: '"3"' } });
    const saved = await api.saveCandidate("a", 2, { originProvider });
    expect(patch).toHaveBeenLastCalledWith("/candidates/a", { origin_provider: originProvider }, { headers: { "If-Match": '"2"' } });
    expect(saved).toMatchObject({ agent: "codex", originProvider, lastEditor: { agent: "human" } });
  }
});
