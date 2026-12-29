import { expect, it, vi } from "vitest";
import { browserClient } from "@/lib/http/client";
import { markCreatedDocument, reportScreen } from "./screen";
import { ageBand, revisionDepth } from "./activity";

vi.mock("@/lib/http/client", () => ({ browserClient: { post: vi.fn().mockResolvedValue({}) } }));
vi.mock("./notice", () => ({ noticeReady: true }));
vi.mock("./use-account-analytics", () => ({ useAccountAnalytics: () => true }));

it("skips automatic navigation after creation and sends only event names", () => {
  markCreatedDocument("new-document");
  reportScreen("document_viewed", "new-document");
  expect(browserClient.post).not.toHaveBeenCalled();
  reportScreen("document_viewed", "new-document");
  reportScreen("search_performed", "private query");
  expect(vi.mocked(browserClient.post).mock.calls).toEqual([
    ["/users/me/analytics/activity", { event: "document_viewed" }],
    ["/users/me/analytics/activity", { event: "search_performed" }],
  ]);
});

it("keeps document and query keys local and sends only reuse categories", () => {
  vi.mocked(browserClient.post).mockClear();
  reportScreen("document_viewed", "private-document/secret-revision", {
    origin: "backlink", depth: revisionDepth(4), saved_age: "30d_plus", registered_age: "under_7d",
    document_age: "30d_plus",
  });
  reportScreen("search_performed", "history/private query", { scope: "history" });
  expect(vi.mocked(browserClient.post).mock.calls).toEqual([
    ["/users/me/analytics/activity", { event: "document_viewed", origin: "backlink", depth: "previous_4_plus",
      saved_age: "30d_plus", registered_age: "under_7d", document_age: "30d_plus" }],
    ["/users/me/analytics/activity", { event: "search_performed", scope: "history" }],
  ]);
});

it("separates the three prior revisions and the 7- and 30-day boundaries", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  expect([0, 6, 7, 29, 30].map(day => ageBand(new Date(now - day * 86_400_000).toISOString(), now)))
    .toEqual(["under_7d", "under_7d", "7_29d", "7_29d", "30d_plus"]);
  expect(ageBand("not-a-date")).toBeUndefined();
  expect([0, 1, 3, 4, undefined].map(revisionDepth))
    .toEqual(["latest", "previous_1_3", "previous_1_3", "previous_4_plus", "unknown"]);
});
