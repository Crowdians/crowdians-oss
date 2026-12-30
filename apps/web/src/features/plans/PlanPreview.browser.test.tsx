import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { translator } from "@/i18n/messages";
import { AppError } from "@/lib/http/app-error";
import { PlanPreview } from "./PlanPreview";

vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });
const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/http/client", () => ({ browserClient: http }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "member" }) }));
vi.mock("@/features/analytics/notice", () => ({ noticeReady: true }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: translator("ko") }) }));

const notice = "/users/me/plan-notice";
const activity = "/users/me/analytics/activity";
const preview = { masked_email: null, document_count: 303, document_limit: 300, history_limit: 3 };
const button = (name: string) => page.getByRole("button", { name, exact: true });
const open = () => button("요금제 미리보기").click();
let consent = false;

beforeEach(() => {
  consent = false;
  vi.resetAllMocks();
  let masked: string | null = null;
  const current = () => ({ data: { ...preview, masked_email: masked } });
  http.get.mockImplementation(async path => path === notice
    ? current() : { data: { collection: true, transfer: consent, decided: true } });
  http.put.mockImplementation(async () => { masked = "m***@example.org"; return current(); });
  http.delete.mockImplementation(async () => { masked = null; return current(); });
  http.post.mockResolvedValue({});
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  root.render(<QueryClientProvider client={client}><PlanPreview origin="home" /></QueryClientProvider>);
  return () => { root.unmount(); container.remove(); client.clear(); };
});

it("미동의자도 직접 입력한 이메일과 두 동의로 신청하고, 다시 열어 취소할 수 있다", async () => {
  await open();
  const title = page.getByRole("heading", { level: 2 });
  await expect.element(title).toHaveTextContent("개인 요금제 미리보기");
  const personal = page.getByRole("article", { name: "개인" });
  await expect.element(personal.getByText("모든 수정 이력을 열람하고 검색할 때")).toBeVisible();
  await expect.element(page.getByRole("article", { name: "무료" }).getByText("출시 예정 기준")).toBeVisible();
  await expect.element(page.getByText(/기존 복원 기한과 무료 요금제 전환 후 7일 중 더 이른 날/)).toBeVisible();
  await expect.element(personal.getByText("₩7,900")).toBeVisible();
  await expect.element(personal.getByText("/월")).toBeVisible();
  await expect.element(personal.getByText("부가세 포함")).toBeVisible();
  await expect.element(page.getByRole("article", { name: "무료" }).getByText("정식 문서 300개")).toBeVisible();
  await expect.element(page.getByText("보유한 정식 문서 303개")).toBeVisible();
  await expect.element(page.getByText("최신본 + 직전 3개 열람")).toBeVisible();
  const email = page.getByRole("textbox", { name: "알림 받을 이메일" });
  const collect = page.getByRole("checkbox", { name: /개인정보 수집/ });
  const launch = page.getByRole("checkbox", { name: /광고성 이메일/ });
  const request = button("출시 알림 신청");
  expect(document.querySelector("dialog form, dialog input")).toBeNull();
  await button("출시 알림 신청하기").click();
  await expect.element(title).toHaveTextContent("개인 요금제 출시 알림");
  await expect.element(page.getByText("설정의 요금제에서 언제든 취소할 수 있어요.")).toBeVisible();
  await expect.element(email).toHaveFocus();
  await expect.element(personal).not.toBeInTheDocument();
  await button("요금제 비교로 돌아가기").click();
  await expect.element(title).toHaveTextContent("개인 요금제 미리보기");
  await expect.element(button("출시 알림 신청하기")).toHaveFocus();
  await expect.element(personal).toBeVisible();
  await expect.element(email).not.toBeInTheDocument();
  await button("출시 알림 신청하기").click();
  await expect.element(email).toHaveFocus();
  expect(http.put).not.toHaveBeenCalled();
  await expect.element(email).toHaveValue("");
  await expect.element(collect).not.toBeChecked();
  await expect.element(launch).not.toBeChecked();
  await expect.element(request).toBeDisabled();
  await email.fill("my-address@example.org");
  await collect.click();
  await expect.element(request).toBeDisabled();
  await launch.click();
  await request.click();
  await expect.element(page.getByRole("status")).toHaveTextContent("m***@example.org 주소로 알림을 신청했어요.");
  await expect.element(page.getByRole("status")).toHaveFocus();
  await expect.element(personal.getByText("출시 알림 신청 완료")).toBeVisible();
  await expect.element(button("알림 신청 취소")).toBeVisible();
  await expect.element(email).not.toBeInTheDocument();
  expect(http.put).toHaveBeenCalledExactlyOnceWith(notice, {
    origin: "home", collection: true, launch_email: true, email: "my-address@example.org",
    consent_version: "personal-launch-v1",
  });
  await button("닫기").click();
  await open();
  await button("알림 신청 취소").click();
  await expect.element(page.getByRole("status")).toHaveTextContent("신청을 취소하고 알림용 이메일을 삭제했어요.");
  await expect.element(page.getByRole("status")).toHaveFocus();
  await expect.element(email).not.toBeInTheDocument();
  await button("출시 알림 신청하기").click();
  await expect.element(email).toHaveValue("");
  await expect.element(collect).not.toBeChecked();
  await expect.element(launch).not.toBeChecked();
  expect(http.delete).toHaveBeenCalledExactlyOnceWith(notice, { params: { origin: "home" } });
  expect(http.post).not.toHaveBeenCalled();
  expect(document.querySelector("select")).toBeNull();
});

it("두 분석 동의가 있을 때만 노출과 정해진 사유를 기록하며 입력 중인 이메일은 전송하지 않는다", async () => {
  consent = true;
  await open();
  await button("출시 알림 신청하기").click();
  await page.getByRole("textbox").fill("private@example.org");
  await expect.element(page.getByRole("combobox")).not.toBeInTheDocument();
  await button("요금제 비교로 돌아가기").click();
  await page.getByRole("combobox").selectOptions(page.getByRole("option", { name: "무료로 충분해요" }));
  await button("출시 알림 신청하기").click();
  await button("요금제 비교로 돌아가기").click();
  await expect.element(page.getByRole("combobox")).toHaveValue("free_enough");
  await button("의견 보내기").click();
  await expect.element(page.getByRole("status")).toHaveTextContent("의견을 보내주셔서 감사해요.");
  await button("출시 알림 신청하기").click();
  await button("요금제 비교로 돌아가기").click();
  await expect.element(page.getByRole("combobox")).not.toBeInTheDocument();
  await expect.element(button("의견 보내기")).not.toBeInTheDocument();
  await expect.element(page.getByRole("status")).toHaveTextContent("의견을 보내주셔서 감사해요.");
  expect(http.post.mock.calls).toEqual([
    [activity, { event: "plan_viewed", origin: "home", notice_state: "available" }],
    [activity, { event: "plan_feedback", origin: "home", answer: "free_enough" }],
  ]);
  expect(http.put).not.toHaveBeenCalled();
});

it("기존 신청자의 조회를 구분하고 Escape로 닫아도 신청은 그대로 둔다", async () => {
  consent = true;
  http.get.mockImplementation(async path => path === notice
    ? { data: { ...preview, masked_email: "x***@example.org" } }
    : { data: { collection: true, transfer: true, decided: true } });
  await open();
  await expect.element(button("알림 신청 취소")).toBeVisible();
  expect(document.querySelector("dialog")?.textContent).toContain("새 문서 등록과 과거 수정본 열람·검색에는 무료 요금제 기준");
  await vi.waitFor(() => expect(http.post).toHaveBeenCalledExactlyOnceWith(activity, {
    event: "plan_viewed", origin: "home", notice_state: "subscribed",
  }));
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() => expect(document.querySelector("dialog")).toBeNull());
  expect(http.delete).not.toHaveBeenCalled();
  expect(http.put).not.toHaveBeenCalled();
});

it("신청 실패 안내는 비교 화면으로 돌아가면 사라지고 취소 실패 시 다시 시도할 수 있다", async () => {
  http.put.mockRejectedValueOnce(new Error());
  http.delete.mockRejectedValueOnce(new Error());
  await open();
  await button("출시 알림 신청하기").click();
  await page.getByRole("textbox").fill("my-address@example.org");
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).click();
  await page.getByRole("checkbox", { name: /광고성 이메일/ }).click();
  await button("출시 알림 신청").click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await button("요금제 비교로 돌아가기").click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await button("출시 알림 신청하기").click();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await button("출시 알림 신청").click();
  await button("알림 신청 취소").click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  await button("알림 신청 취소").click();
  await expect.element(page.getByRole("status")).toHaveTextContent("신청을 취소하고 알림용 이메일을 삭제했어요.");
});

it("409 이후 재조회에서 다른 탭의 신청이 확인되면 오류 없이 신청 상태를 보여준다", async () => {
  await open();
  await button("출시 알림 신청하기").click();
  await page.getByRole("textbox").fill("my-address@example.org");
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).click();
  await page.getByRole("checkbox", { name: /광고성 이메일/ }).click();
  http.put.mockRejectedValueOnce(new AppError(409, "launch_notice_exists", "Already subscribed"));
  http.get.mockResolvedValueOnce({ data: { ...preview, masked_email: "x***@example.org" } });
  await button("출시 알림 신청").click();
  await expect.element(page.getByRole("status")).toHaveTextContent("x***@example.org 주소로 알림을 신청했어요.");
  await expect.element(page.getByRole("status")).toHaveFocus();
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  await expect.element(page.getByRole("textbox")).not.toBeInTheDocument();
  await button("알림 신청 취소").click();
  await expect.element(button("출시 알림 신청하기")).toBeVisible();
});

it("오프라인에서 신청이 실패해도 멈추지 않고 오류를 보여 주며 닫을 수 있다", async () => {
  await open();
  await button("출시 알림 신청하기").click();
  await page.getByRole("textbox").fill("my-address@example.org");
  await page.getByRole("checkbox", { name: /개인정보 수집/ }).click();
  await page.getByRole("checkbox", { name: /광고성 이메일/ }).click();
  http.put.mockRejectedValueOnce(new Error("offline"));
  http.get.mockRejectedValueOnce(new Error("offline"));
  onlineManager.setOnline(false);
  try {
    await button("출시 알림 신청").click();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(button("닫기")).toBeEnabled();
    await button("닫기").click();
    await vi.waitFor(() => expect(document.querySelector("dialog")).toBeNull());
  } finally {
    onlineManager.setOnline(true);
  }
});

it("내부에서 시작한 드래그와 저장 중인 배경 클릭은 무시하고 저장 후 배경 클릭으로 닫는다", async () => {
  http.get.mockResolvedValue({ data: { ...preview, masked_email: "x***@example.org" } });
  let finish!: () => void;
  http.delete.mockReturnValue(new Promise(resolve => {
    finish = () => resolve({ data: preview });
  }));
  await open();
  await expect.element(button("알림 신청 취소")).toBeVisible();
  const dialog = document.querySelector("dialog")!;
  function releaseOutside(start: Element) {
    start.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: -1 }));
    dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: -1 }));
  }

  releaseOutside(dialog.querySelector("h2")!);
  await button("알림 신청 취소").click();
  await expect.element(button("닫기")).toBeDisabled();
  releaseOutside(dialog);
  finish();
  await expect.element(button("닫기")).toBeEnabled();
  releaseOutside(dialog);
  await vi.waitFor(() => expect(document.querySelector("dialog")).toBeNull());
});
