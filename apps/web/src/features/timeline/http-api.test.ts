import { expect, it, vi } from "vitest";
import { createRepositoryApi } from "@/features/repository/http-api";
import { formatTimelineDate } from "@/lib/format/relative-time";
import { createTimelineApi } from "./http-api";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/client", () => ({ browserClient: { get } }));

it("상세와 미리보기에서 일괄 등록만 등록 시각을 사용한다", async () => {
  const saved = "2026-12-01T18:00:00Z";
  const registered = "2026-12-27T03:00:00Z";
  const items = ["batch", "linked", "edited", "registered"].map((event) => ({
    event, event_id: event, revision_id: "revision", revision_number: 1,
    document_id: "document", repository_id: "repo", agent: "codex",
    date: event === "batch" ? "2026-12-27" : "2026-12-01",
    registered_at: registered, saved_at: saved,
  }));
  get.mockResolvedValue({ data: { items, next_cursor: null, counts_30d: {}, agents_30d: {} } });
  const page = await createTimelineApi().list("repo", { event: "", type: "" });
  const preview = await createRepositoryApi().getTimeline("repo", { limit: 6 });
  for (const events of [page.items, preview]) {
    expect(events.map((e) => e.occurredAt)).toEqual([registered, saved, saved, saved]);
  }
});

it("오래된 기록은 날짜 머리글과 같은 UTC 날짜로 표시한다", () => {
  const now = Date.parse("2026-12-27T03:00:00Z");
  const saved = "2026-12-02T03:00:00+09:00";
  expect(formatTimelineDate(saved, now, "ko")).toBe("12월 1일");
  expect(formatTimelineDate(saved, now, "en")).toBe("Dec 1");
});

it("keeps batch documents linked to the revisions registered together", async () => {
  const document = { document_id: "d1", revision_id: "r1", title: "Decision", type: "decision", is_new: false };
  get.mockResolvedValueOnce({ data: { items: [{ event: "batch", batch: { documents: [document] } }] } });
  const page = await createTimelineApi().list("repo", { event: "batch", type: "" });
  expect(page.items[0]?.batch?.documents).toEqual([
    { documentId: "d1", revisionId: "r1", title: "Decision", type: "decision", isNew: false },
  ]);
});
