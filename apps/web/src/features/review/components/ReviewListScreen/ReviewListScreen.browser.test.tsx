import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import "@/styles/globals.scss";
import { translator } from "@/i18n/messages";
import { InboxScreen } from "@/features/inbox/components/InboxScreen/InboxScreen";
import { ReviewListScreen } from "./ReviewListScreen";

const { navigate, listSubmissions, registerBatch } = vi.hoisted(() => ({
  navigate: vi.fn(), listSubmissions: vi.fn(), registerBatch: vi.fn(),
}));
vi.mock("next/link", () => ({
  __esModule: true,
  default: (props: ComponentProps<"a">) => <a {...props} onClick={e => { e.preventDefault(); navigate(props.href); }} />,
}));
vi.mock("next/image", () => ({ __esModule: true, default: () => null }));
vi.mock("@/components/layout/PageBar/PageBar", () => ({ PageBar: () => null }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user" }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("@/features/inbox/components/RegistrationToast", () => ({ useRegistrationToast: () => vi.fn() }));
vi.mock("@/features/inbox/components/InboxActions/InboxActions", () => ({ InboxEmptyState: () => null }));
vi.mock("@/features/inbox/api", () => ({ inboxApi: { listSubmissions, registerBatch } }));

function submission(repositoryId: string, submissionId: string, agent: string, day: number, ...titles: string[]) {
  return {
    repositoryId, repositoryName: repositoryId === "a" ? "알림" : "스토어", submissionId, title: submissionId,
    agent, source: "cli", submittedAt: "2026-12-0" + day, candidateCount: titles.length,
    candidates: titles.map((title, i) => ({ candidateId: submissionId + i, title, type: "proposal", agent, version: 1 })),
  };
}
const latest = submission("a", "daily", "codex", 3, "매일 알림");
const other = submission("b", "store", "codex", 2, "결제 화면");
const largest = submission("a", "weekly", "claude-code", 1, "주간 요약", "발송 시간");

function mount(screen: ReactNode, items = [latest, other, largest]) {
  listSubmissions.mockResolvedValue(items);
  registerBatch.mockResolvedValue({ newDocuments: 1, revisions: 0, documents: [], registrationId: "registration" });
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  root.render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>);
  afterEachCleanup = () => { root.unmount(); container.remove(); client.clear(); };
  return container;
}

let afterEachCleanup: () => void;
afterEach(() => { afterEachCleanup(); vi.clearAllMocks(); });

const button = (name: string | RegExp) => page.getByRole("button", { name });
async function clickRow(container: HTMLElement) {
  const link = page.getByRole("link", { name: /매일 알림/ });
  await expect.element(link).toBeVisible();
  const row = link.element();
  expect(row.getBoundingClientRect().width).toBe(row.closest("li")!.getBoundingClientRect().width);
  expect(row.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  expect(container.textContent).not.toContain("검토하기");
  await link.getByText("매일 알림").click();
  expect(navigate).toHaveBeenCalledWith("/repositories/a/inbox/daily?candidate=daily0");
}

it("저장소 툴바 끝의 새로고침을 카드 안쪽에 맞추고 행 전체에서 후보를 연다", async () => {
  const container = mount(<InboxScreen repositoryId="a" />, [latest]);
  await clickRow(container);
  const refresh = button("새로고침").element();
  const toolbar = page.getByRole("searchbox").element().parentElement!;
  expect(toolbar.lastElementChild).toBe(refresh);
  expect(toolbar.contains(page.getByRole("combobox", { name: "문서 유형 필터" }).element())).toBe(true);
  expect(refresh.closest("header")).toBeNull();
  expect(refresh.querySelector("svg")?.getBoundingClientRect().width).toBe(16);
  expect(getComputedStyle(refresh).fontSize).toBe("14px");
  const textRight = refresh.getBoundingClientRect().right - parseFloat(getComputedStyle(refresh).paddingRight);
  expect(textRight).toBeCloseTo(button("추천대로 등록").element().getBoundingClientRect().right, 0);
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await button("새로고침").click();
  expect(listSubmissions).toHaveBeenCalledTimes(2);
  expect(listSubmissions).toHaveBeenLastCalledWith("a");
});

it("전체 검토함에서 저장소를 독립적으로 접고 펼치며 접힌 후보도 모두 등록에 포함한다", async () => {
  const container = mount(<ReviewListScreen />);
  const first = button(/알림/);
  const second = button(/스토어/);
  await expect.element(first).toHaveAttribute("aria-expanded", "true");
  expect(first.element().querySelector('[aria-label="후보 3개"]')?.textContent).toBe("3");
  expect(second.element().getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelectorAll("li a")).toHaveLength(3);
  await clickRow(container);
  await second.click();
  await expect.element(page.getByRole("link", { name: /결제 화면/ })).toBeVisible();
  await first.click();
  await expect.element(first).toHaveAttribute("aria-expanded", "false");
  expect(container.querySelectorAll("li a")).toHaveLength(1);
  await button("모두 등록 4").click();
  await button("4개 등록").click();
  await vi.waitFor(() => expect(registerBatch).toHaveBeenCalledWith(
    { confirmedLinkCounts: {} }, { daily0: 1, weekly0: 1, weekly1: 1, store0: 1 },
  ));
});

it("정렬과 검색·작성자 필터에 맞게 카드 순서와 그룹 수, 등록 범위를 갱신한다", async () => {
  const container = mount(<ReviewListScreen />);
  await expect.element(button(/알림/)).toBeVisible();
  await page.getByRole("combobox", { name: "정렬" }).click();
  await page.getByRole("option", { name: "후보수" }).click();
  expect(container.querySelector("h3")?.textContent).toContain("weekly");
  await page.getByRole("searchbox").fill("알림");
  await expect.element(button("모두 등록 3")).toBeVisible();
  expect(container.querySelectorAll("h2 button")).toHaveLength(1);
  await page.getByRole("combobox", { name: "작성자 필터" }).click();
  await page.getByRole("option", { name: "Claude Code" }).click();
  await expect.element(button("모두 등록 2")).toBeVisible();
  expect(button(/알림/).element().querySelector('[aria-label="후보 2개"]')?.textContent).toBe("2");
  await button("모두 등록 2").click();
  await button("2개 등록").click();
  await vi.waitFor(() => expect(registerBatch).toHaveBeenCalledWith(
    { repositoryId: "a", submissionId: "weekly", confirmedLinkCounts: {} }, { weekly0: 1, weekly1: 1 },
  ));
});

it("전체 목록에 카드가 하나여도 추천대로 등록은 해당 제출로 한정한다", async () => {
  mount(<ReviewListScreen />, [latest]);
  await button("추천대로 등록").click();
  await vi.waitFor(() => expect(registerBatch).toHaveBeenCalledWith(
    { repositoryId: "a", submissionId: "daily", confirmedLinkCounts: {} }, { daily0: 1 },
  ));
});

it("필터 중에는 접혀 있던 저장소도 모두 펼치고, 해제하면 기존 펼침 상태를 복원한다", async () => {
  mount(<ReviewListScreen />);
  const first = button(/알림/);
  const second = button(/스토어/);
  await expect.element(first).toHaveAttribute("aria-expanded", "true");
  await expect.element(second).toHaveAttribute("aria-expanded", "false");

  // 두 저장소 모두 매칭되는 작성자 필터를 걸면 둘 다 펼쳐진다.
  await page.getByRole("combobox", { name: "작성자 필터" }).click();
  await page.getByRole("option", { name: "Codex" }).click();
  await expect.element(first).toHaveAttribute("aria-expanded", "true");
  await expect.element(second).toHaveAttribute("aria-expanded", "true");
  await expect.element(page.getByRole("link", { name: /결제 화면/ })).toBeVisible();

  // 필터 해제 시 원래 상태(알림 열림, 스토어 닫힘)로 돌아온다.
  await page.getByRole("combobox", { name: "작성자 필터" }).click();
  await page.getByRole("option", { name: "전체" }).click();
  await expect.element(first).toHaveAttribute("aria-expanded", "true");
  await expect.element(second).toHaveAttribute("aria-expanded", "false");

  // 직접 접어 둔 저장소만 검색돼도 결과를 숨기지 않고 펼친다.
  await page.getByRole("searchbox").fill("스토어");
  await expect.element(second).toHaveAttribute("aria-expanded", "true");
  await expect.element(page.getByRole("link", { name: /결제 화면/ })).toBeVisible();
});

it("정렬로 저장소 순서가 바뀌어도 기본으로 열려 있던 저장소가 접히지 않는다", async () => {
  const smallerLatest = submission("a", "daily", "codex", 3, "매일 알림");
  const biggerOlder = submission("b", "store", "codex", 1, "결제 화면", "영수증", "환불");
  mount(<ReviewListScreen />, [smallerLatest, biggerOlder]);
  const first = button(/알림/);
  const second = button(/스토어/);
  await expect.element(first).toHaveAttribute("aria-expanded", "true");
  await expect.element(second).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("combobox", { name: "정렬" }).click();
  await page.getByRole("option", { name: "후보수" }).click();
  // 스토어가 맨 위로 올라와도 보던 알림은 열린 상태를 유지하고 스토어는 저절로 열리지 않는다.
  await expect.element(first).toHaveAttribute("aria-expanded", "true");
  await expect.element(second).toHaveAttribute("aria-expanded", "false");
});

it("제출 묶음 제목이 길어 말줄임돼도 후보 수는 잘리지 않고 별도로 표시된다", async () => {
  const longTitle = "매우 긴 제출 묶음 제목이 화면 너비를 넘어 말줄임 처리가 되어도 후보 개수 표시는 끝까지 보여야 한다 ".repeat(3);
  const longSubmission = { ...latest, title: longTitle };
  const container = mount(<ReviewListScreen />, [longSubmission]);
  await expect.element(page.getByRole("link", { name: /후보 1개/ })).toBeVisible();
  const heading = container.querySelector("h3")!;
  const [titleEl, countEl] = heading.querySelectorAll("span");
  expect(titleEl).toBeTruthy();
  expect(countEl?.textContent).toBe("· 후보 1개");
  expect(countEl!.scrollWidth).toBeLessThanOrEqual(countEl!.clientWidth);
  expect(countEl!.getBoundingClientRect().right).toBeLessThanOrEqual(heading.getBoundingClientRect().right + 1);
});
