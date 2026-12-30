import { expect, it, vi } from "vitest";
import { toHome } from "./http-api";

vi.mock("@/lib/http/client", () => ({ browserClient: {} }));

it("개인 구독 한도와 기록 환산 기준, 항목별 바이트를 보존한다", () => {
  const breakdown = { current: 12, history: 34, inbox: 56, restorable: 78 };
  const home = toHome({
    repository_count: 1,
    documents: { count: 103, limit: 100 },
    storage: { used_bytes: 180, limit_bytes: 5_000_000_000, record_estimate_bytes: 20_000, breakdown, deleted_documents: 2, deleted_repositories: 1 },
    agent_reads: { used: 0, limit: 20 },
    submissions: [],
    recent_documents: [],
    activity: { daily: {}, today_created: 0, daily_max: 0, longest_streak: 0, current_streak: 0 },
  });
  expect(home.documents).toEqual({ count: 103, limit: 100 });
  expect(home.storage).toEqual({ usedBytes: 180, limitBytes: 5_000_000_000, recordEstimateBytes: 20_000, breakdown, deletedDocuments: 2, deletedRepositories: 1 });
});

it("구 API 응답에 documents가 없어도 기본값으로 안전하게 처리한다", () => {
  const breakdown = { current: 0, history: 0, inbox: 0, restorable: 0 };
  const home = toHome({
    repository_count: 0,
    storage: { used_bytes: 0, limit_bytes: 100_000_000, record_estimate_bytes: 20_000, breakdown, deleted_documents: 0, deleted_repositories: 0 },
    agent_reads: { used: 0, limit: 20 },
    submissions: [],
    recent_documents: [],
    activity: { daily: {}, today_created: 0, daily_max: 0, longest_streak: 0, current_streak: 0 },
  });
  expect(home.documents).toEqual({ count: 0, limit: 300 });
});
