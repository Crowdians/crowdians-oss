import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { browserClient } from "@/lib/http/client";
import { chooseAnalytics, removalPending, retryVisitRemoval, VISITOR } from "./consent";
import { captureVisit, confirmGuest, hasSession } from "./visitor";

vi.mock("@/lib/http/client", () => ({ browserClient: { head: vi.fn(), delete: vi.fn().mockResolvedValue({}), post: vi.fn().mockResolvedValue({}) } }));
vi.mock("./notice", () => ({ noticeReady: true }));

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage), removeItem: storage.delete.bind(storage) });
  vi.stubGlobal("document", { cookie: "", referrer: "https://example.org/path?query=private" });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("location", new URL("https://crowdians.com/landing/en?query=private"));
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("requires the visitor's consent after confirmed expiry and ignores a later login", async () => {
  document.cookie = "csrfToken=" + crypto.randomUUID();
  vi.mocked(browserClient.head).mockResolvedValueOnce({ headers: { "x-session-rejected": "1" } });
  expect(await confirmGuest()).toBe(true);
  expect(hasSession()).toBe(false);
  captureVisit("landing_viewed");
  expect(browserClient.post).not.toHaveBeenCalled();
  chooseAnalytics(true);
  captureVisit("landing_viewed");
  document.cookie = "csrfToken=" + crypto.randomUUID();
  expect(hasSession()).toBe(true);
  captureVisit("guide_viewed");
  expect(browserClient.post).toHaveBeenCalledTimes(1);
});

it("does not enable guest visits on error or a response from the previous login", async () => {
  document.cookie = "csrfToken=" + crypto.randomUUID();
  vi.mocked(browserClient.head).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ headers: { "x-session-rejected": "1" } });
  expect(await confirmGuest()).toBe(false);
  const pending = confirmGuest();
  document.cookie = "csrfToken=" + crypto.randomUUID();
  expect(await pending).toBe(false);
  expect(hasSession()).toBe(true);
});

it("requires consent, omits URLs and removes the identifier on withdrawal", () => {
  captureVisit("landing_viewed");
  expect(browserClient.post).not.toHaveBeenCalled();
  chooseAnalytics(true);
  captureVisit("landing_viewed");
  expect(browserClient.post).toHaveBeenCalledWith("/analytics", {
    id: localStorage.getItem(VISITOR), source: "external", event: "landing_viewed",
  });
  chooseAnalytics(false);
  captureVisit("setup_prompt_copied");
  expect(localStorage.getItem(VISITOR)).toBeUndefined();
  expect(browserClient.post).toHaveBeenCalledTimes(1);
});

it("ignores account pages and signed-in visits", () => {
  chooseAnalytics(true);
  location.pathname = "/documents/example";
  captureVisit("landing_viewed");
  location.pathname = "/";
  document.cookie = "csrfToken=";
  captureVisit("landing_viewed");
  expect(browserClient.post).not.toHaveBeenCalled();
});

it("attributes only the first guide view to an external referral", () => {
  chooseAnalytics(true);
  location.pathname = "/en/docs";
  captureVisit("guide_viewed");
  location.pathname = "/en/docs/cli";
  captureVisit("guide_viewed");
  captureVisit("setup_prompt_copied");
  expect(vi.mocked(browserClient.post).mock.calls.map(([, body]) => (body as { source: string }).source))
    .toEqual(["external", "internal", "internal"]);
});

it.each([
  ["decision-log-template", "decision_log"],
  ["claude-code-history-viewer", "claude_code"],
  ["codex-history-viewer&utm_content=en", "codex_en"],
  ["codex-history-viewer&utm_content=ja", "codex_ja"],
  ["codex-history-viewer", "codex"],
])("counts the first consented landing from %s without a referrer", (query, source) => {
  vi.stubGlobal("document", { cookie: "", referrer: "" });
  location.pathname = "/";
  location.search = "?utm_source=" + query + "&utm_medium=referral&utm_campaign=free_tools&note=never-forward";
  captureVisit("landing_viewed");
  expect(browserClient.post).not.toHaveBeenCalled();
  chooseAnalytics(true);
  captureVisit("landing_viewed");
  const id = localStorage.getItem(VISITOR);
  expect(browserClient.post).toHaveBeenCalledExactlyOnceWith("/analytics", { event: "landing_viewed", id, source });
  location.pathname = "/landing/ko";
  captureVisit("landing_viewed");
  captureVisit("setup_prompt_copied");
  location.pathname = "/ko/docs";
  captureVisit("guide_viewed");
  expect(vi.mocked(browserClient.post).mock.calls.slice(1).map(([, body]) => body)).toEqual([
    { event: "landing_viewed", id, source: "internal" },
    { event: "setup_prompt_copied", id, source: "internal" },
    { event: "guide_viewed", id, source: "internal" },
  ]);
});

it.each([
  "utm_source=decision-log-template",
  "utm_source=unknown&utm_campaign=free_tools&utm_medium=referral",
  "utm_source=codex-history-viewer&utm_campaign=other&utm_medium=referral",
  "utm_source=codex-history-viewer&utm_campaign=free_tools&utm_medium=email",
  "utm_source=codex-history-viewer&utm_campaign=free_tools&utm_medium=referral&utm_content=other",
  "utm_source=claude-code-history-viewer&utm_campaign=free_tools&utm_medium=referral&utm_content=ja",
  "utm_source=codex-history-viewer&utm_campaign=free_tools&utm_medium=referral&utm_content=en&utm_content=ja",
  "utm_source=decision-log-template&utm_source=unknown&utm_medium=referral&utm_campaign=free_tools",
])("keeps ordinary attribution for an unrecognized campaign (%s)", query => {
  chooseAnalytics(true);
  location.search = "?" + query;
  captureVisit("landing_viewed");
  expect(browserClient.post).toHaveBeenCalledExactlyOnceWith("/analytics", {
    event: "landing_viewed", id: localStorage.getItem(VISITOR), source: "external",
  });
});

it("does not assign tool referrals to guide or copy events, even with a campaign in the URL", () => {
  chooseAnalytics(true);
  location.search = "?utm_source=decision-log-template&utm_medium=referral&utm_campaign=free_tools";
  location.pathname = "/en/docs";
  captureVisit("setup_prompt_copied");
  captureVisit("guide_viewed");
  for (const [, body] of vi.mocked(browserClient.post).mock.calls) {
    expect(body).toMatchObject({ source: "external" });
  }
  expect(browserClient.post).toHaveBeenCalledTimes(2);
});

it("retries offline withdrawals before using a fresh identifier", async () => {
  chooseAnalytics(true);
  captureVisit("landing_viewed");
  const id = localStorage.getItem(VISITOR);
  vi.mocked(browserClient.delete).mockRejectedValueOnce(new Error("offline"));
  chooseAnalytics(false);
  await Promise.resolve();
  expect(removalPending()).toBe(true);
  chooseAnalytics(true);
  captureVisit("landing_viewed");
  expect(browserClient.post).toHaveBeenCalledTimes(1);
  await retryVisitRemoval();
  expect(browserClient.delete).toHaveBeenCalledTimes(2);
  expect(browserClient.delete).toHaveBeenLastCalledWith("/analytics", { data: { id } });
  expect(removalPending()).toBe(false);
  captureVisit("landing_viewed");
  expect(localStorage.getItem(VISITOR)).not.toBe(id);
});
