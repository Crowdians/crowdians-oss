import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { documentsApi } from "@/features/documents/api";
import { translator } from "@/i18n/messages";
import { AppError } from "@/lib/http/app-error";
import { UsagePanel } from "./UsagePanel";

vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user", providers: [] }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("@/features/documents/api", () => ({
  documentsApi: { previewPurgeAll: vi.fn(), purgeAll: vi.fn() },
}));
vi.mock("@/features/home/hooks/use-home", () => ({
  useHome: () => ({
    data: {
      storage: {
        usedBytes: 1000, limitBytes: 5000, deletedDocuments: 1, deletedRepositories: 0,
        breakdown: { current: 0, history: 0, inbox: 0, restorable: 1000 },
      },
      documents: { count: 303, limit: 300 },
      agentReads: { used: 0, limit: 20 },
    },
    refetch: vi.fn(),
  }),
}));

const initial = { deletedDocuments: 2, deletedRepositories: 1, restorableBytes: 3000, etag: '"original"' };
const emptyAll = () => page.getByRole("button", { name: "모두 비우기" });
const checkProgress = () => page.getByRole("button", { name: "진행 상황 확인" });
const reviewRemaining = () => page.getByRole("button", { name: "남은 항목 확인" });
const cleared = { deletedDocuments: 0, deletedRepositories: 0, restorableBytes: 0, etag: '"empty"' };

beforeEach(() => {
  vi.mocked(documentsApi.previewPurgeAll).mockReset().mockResolvedValue(initial);
  vi.mocked(documentsApi.purgeAll).mockReset().mockResolvedValue(undefined);
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  root.render(<QueryClientProvider client={client}><UsagePanel onBusyChange={vi.fn()} /></QueryClientProvider>);
  return () => {
    root.unmount();
    container.remove();
    client.clear();
  };
});

it("무료 기준을 넘은 문서 수는 그대로 표시하고 진행률은 100%로 제한한다", async () => {
  await expect.element(page.getByRole("heading", { name: /전체 문서/ }).getByText("303 / 300개")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "요금제 미리보기" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("progressbar", { name: "전체 문서" })).toHaveAttribute("aria-valuenow", "100");
});

it("확인한 버전이 만료되면 자동 재시도하지 않고 새 확인을 받는다", async () => {
  vi.mocked(documentsApi.purgeAll).mockRejectedValueOnce(new AppError(412, "stale_version", ""));
  await emptyAll().click();
  await expect.element(page.getByText("문서 2개 · 저장소 1개 · 3 KB")).toBeVisible();
  vi.mocked(documentsApi.previewPurgeAll).mockResolvedValue({ ...initial, etag: '"replacement"' });
  await emptyAll().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("삭제 대상이 바뀌어 비우지 않았어요. 남은 항목을 다시 확인해 주세요.");
  expect(vi.mocked(documentsApi.purgeAll).mock.calls[0]?.[0]).toBe('"original"');
  await reviewRemaining().click();
  await expect.element(page.getByText("문서 2개 · 저장소 1개 · 3 KB")).toBeVisible();
  expect(documentsApi.purgeAll).toHaveBeenCalledTimes(1);
  await emptyAll().click();
  await expect.element(page.getByRole("status")).toHaveTextContent("비우기를 마쳤어요. 남은 항목을 확인해 주세요.");
  expect(vi.mocked(documentsApi.purgeAll).mock.calls[1]?.[0]).toBe('"replacement"');
});

it("응답이 끊기면 진행 상태만 다시 읽고 남은 항목의 새 확인을 기다린다", async () => {
  let disconnect!: () => void;
  vi.mocked(documentsApi.purgeAll).mockImplementationOnce(() => new Promise<void>((_, reject) => {
    disconnect = () => reject(new AppError(0, "network_error", ""));
  }));
  await emptyAll().click();
  await expect.element(page.getByText("문서 2개 · 저장소 1개 · 3 KB")).toBeVisible();
  vi.mocked(documentsApi.previewPurgeAll)
    .mockRejectedValueOnce(new AppError(409, "purge_in_progress", ""))
    .mockResolvedValueOnce({ deletedDocuments: 1, deletedRepositories: 0, restorableBytes: 1000, etag: '"remaining"' })
    .mockResolvedValueOnce(cleared);
  await emptyAll().click();
  await expect.element(page.getByRole("status")).toHaveTextContent("삭제한 항목을 비우고 있어요.");
  await expect.element(emptyAll()).not.toBeInTheDocument();
  disconnect();
  await expect.element(page.getByRole("status")).toHaveTextContent("아직 비우는 중이에요. 잠시 후 진행 상황을 확인해 주세요.");
  await expect.element(emptyAll()).not.toBeInTheDocument();
  await checkProgress().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("일부 항목은 이미 삭제됐을 수 있어요. 남은 항목을 다시 확인해 주세요.");
  await expect.element(page.getByText("문서 1개 · 저장소 0개 · 1 KB")).toBeVisible();
  await reviewRemaining().click();
  await expect.element(page.getByText("삭제한 문서와 저장소를 모두 비울까요?")).toBeVisible();
  expect(documentsApi.purgeAll).toHaveBeenCalledTimes(1);
  await emptyAll().click();
  await expect.element(page.getByRole("status")).toHaveTextContent("삭제한 문서와 저장소를 모두 비웠어요.");
  expect(vi.mocked(documentsApi.purgeAll).mock.calls.map(([etag]) => etag)).toEqual(['"original"', '"remaining"']);
});

it("삭제 직후 조회도 실패하면 기존 확인을 버리고, 뒤늦은 완료를 조회만 한다", async () => {
  await emptyAll().click();
  await expect.element(page.getByText("삭제한 문서와 저장소를 모두 비울까요?")).toBeVisible();
  vi.mocked(documentsApi.purgeAll).mockRejectedValueOnce(new AppError(503, "timeout", ""));
  vi.mocked(documentsApi.previewPurgeAll).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(cleared);
  await emptyAll().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("정보를 불러오지 못했어요");
  await expect.element(emptyAll()).not.toBeInTheDocument();
  await checkProgress().click();
  await expect.element(page.getByRole("status")).toHaveTextContent("현재 비울 항목이 없어요.");
  expect(documentsApi.purgeAll).toHaveBeenCalledTimes(1);
});

it("재인증으로 넘어가면 이전 확인과 삭제 요청을 재사용하지 않는다", async () => {
  vi.mocked(documentsApi.purgeAll).mockRejectedValueOnce(new AppError(403, "reauthentication_required", ""));
  await emptyAll().click();
  await expect.element(page.getByText("삭제한 문서와 저장소를 모두 비울까요?")).toBeVisible();
  await emptyAll().click();
  await expect.element(page.getByText("본인 확인이 필요해요")).toBeVisible();
  await page.getByRole("button", { name: "취소" }).click();
  await expect.element(page.getByRole("progressbar", { name: "기록 공간" })).toBeVisible();
  await expect.element(page.getByText("삭제한 문서와 저장소를 모두 비울까요?")).not.toBeInTheDocument();
  expect(documentsApi.previewPurgeAll).toHaveBeenCalledTimes(1);
  expect(documentsApi.purgeAll).toHaveBeenCalledTimes(1);
});

it("취소한 뒤 다시 조회하지 못하면 이전 확인을 재사용하지 않는다", async () => {
  await emptyAll().click();
  await page.getByRole("button", { name: "취소" }).click();
  vi.mocked(documentsApi.previewPurgeAll).mockRejectedValueOnce(new Error("offline"));
  await emptyAll().click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("정보를 불러오지 못했어요");
  expect(documentsApi.purgeAll).not.toHaveBeenCalled();
});
