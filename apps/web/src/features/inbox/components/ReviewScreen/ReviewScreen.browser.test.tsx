import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it, vi } from "vitest";
import { messages } from "@/constants/messages";
import { AppError } from "@/lib/http/app-error";
import { queryKeys } from "@/lib/query/keys";
import { translator } from "@/i18n/messages";
import { ReviewScreen } from "./ReviewScreen";

vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });
const { push, replace, saveCandidate, registerCandidate } = vi.hoisted(() => ({
  push: vi.fn(), replace: vi.fn(), saveCandidate: vi.fn(), registerCandidate: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));
vi.mock("next/link", () => ({
  __esModule: true,
  default: ({ scroll, children, href }: { scroll: boolean; children: ReactNode; href: string }) =>
    <a href={href} data-scroll={String(scroll)} onClick={event => { event.preventDefault(); push(href, { scroll }); }}>{children}</a>,
}));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user" }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("../RegistrationToast", () => ({ useRegistrationToast: () => vi.fn(), useRegistrationSlot: () => null }));
vi.mock("../BatchConfirm/BatchConfirm", () => ({ BatchConfirm: () => null }));
vi.mock("@/features/commits/CommitLinks", () => ({ CommitLinks: () => null }));
vi.mock("@/features/links/components/LinkPickerDialog/LinkPickerDialog", () => ({ LinkPickerDialog: () => null }));

const detail = (candidateId: string, title: string) => ({
  candidateId, title, submissionId: "group", status: "reviewing", type: "decision",
  markdown: "본문\n".repeat(120), links: [], commits: [], version: 1,
});
let next: ReturnType<typeof Promise.withResolvers<ReturnType<typeof detail>>>;
vi.mock("../../api", () => ({
  inboxApi: {
    saveCandidate, registerCandidate, setReviewState: vi.fn(),
    getSubmission: async () => ({
      submissionId: "group", repositoryId: "repo", submittedAt: "2026-01-01", candidateCount: 3,
      candidates: ["a", "b", "c"].map(candidateId => ({ candidateId, title: candidateId })),
    }),
    getCandidate: async (id: string) => id === "b" ? next.promise : detail(id, id === "a" ? "first" : "third"),
  },
}));

async function mountReview() {
  next = Promise.withResolvers<ReturnType<typeof detail>>();
  push.mockReset();
  replace.mockReset();
  saveCandidate.mockReset();
  registerCandidate.mockReset();
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const show = (id: string) => root.render(<QueryClientProvider client={client}>
    <ReviewScreen repositoryId="repo" submissionId="group" candidateParam={id} />
  </QueryClientProvider>);
  const title = () => container.querySelector<HTMLTextAreaElement>('textarea[aria-label="제목"]');
  const link = (id: string) => container.querySelector<HTMLAnchorElement>(`aside a[href$="=${id}"]`)!;
  show("a");
  await vi.waitFor(() => expect(title()?.value).toBe("first"));
  const refresh = (latest: ReturnType<typeof detail>) =>
    client.setQueryData([...queryKeys.inbox("user", "repo"), "candidate", "a"], latest);
  return { container, show, title, link, refresh, close: () => {
    root.unmount();
    container.remove();
    client.clear();
    next.resolve(detail("b", "second"));
  } };
}

it("후보 전환 중 스크롤과 편집기 높이를 유지하고 새 후보에서 편집 상태를 초기화한다", async () => {
  const { container, show, title, link, close } = await mountReview();
  try {
    expect(link("b").getAttribute("data-scroll")).toBe("false");
    const first = title();
    window.scrollTo(0, 600);
    show("b");
    await vi.waitFor(() => expect(container.querySelector("section[inert] textarea")).toBe(first));
    expect(window.scrollY).toBe(600);
    next.resolve(detail("b", "second"));
    await vi.waitFor(() => expect(title()?.value).toBe("second"));
    expect(container.querySelector("section[inert]")).toBeNull();
    expect(window.scrollY).toBe(600);
  } finally {
    close();
  }
});

it("A의 변경을 버리고 B를 불러오는 동안 C로 이동하면 다시 묻거나 A를 저장하지 않는다", async () => {
  const { container, show, title, link, close } = await mountReview();
  try {
    const input = title()!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "unsaved");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    link("b").click();
    const dialog = () => container.querySelector('dialog[open][aria-labelledby="unsaved-title"]');
    await vi.waitFor(() => expect(dialog()).toBeTruthy());
    expect(push).not.toHaveBeenCalled();
    Array.from(dialog()!.querySelectorAll("button")).find(button => button.textContent === "변경 버리기")!.click();
    expect(push).toHaveBeenCalledWith("/repositories/repo/inbox/group?candidate=b", { scroll: false });
    show("b");
    await vi.waitFor(() => expect(container.querySelector("section[inert]")).toBeTruthy());
    await vi.waitFor(() => expect(dialog()).toBeNull());
    link("c").click();
    expect(push).toHaveBeenLastCalledWith("/repositories/repo/inbox/group?candidate=c", { scroll: false });
    show("c");
    await vi.waitFor(() => expect(title()?.value).toBe("third"));
    expect(dialog()).toBeNull();
    expect(saveCandidate).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  } finally {
    close();
  }
});

it("A의 변경을 버리고 B를 불러오는 동안 A로 돌아와도 버린 편집이 복원되지 않는다", async () => {
  const { container, show, title, link, close } = await mountReview();
  try {
    const input = title()!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "unsaved");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    link("b").click();
    const dialog = () => container.querySelector('dialog[open][aria-labelledby="unsaved-title"]');
    await vi.waitFor(() => expect(dialog()).toBeTruthy());
    Array.from(dialog()!.querySelectorAll("button")).find(button => button.textContent === "변경 버리기")!.click();
    show("b");
    await vi.waitFor(() => expect(container.querySelector("section[inert]")).toBeTruthy());
    link("a").click();
    show("a");
    await vi.waitFor(() => expect(container.querySelector("section[inert]")).toBeNull());
    expect(title()?.value).toBe("first");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(dialog()).toBeNull();
    expect(saveCandidate).not.toHaveBeenCalled();
  } finally {
    close();
  }
});

function editTitle(input: HTMLTextAreaElement) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "local title");
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const registrationButtons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("button")).filter(button => ["정식 등록", "이 후보만 등록"].includes(button.textContent ?? ""));

it("제목을 편집하는 사이 다른 기기에서 본문을 바꾸면 입력을 유지하고 등록과 이동 전 저장을 막는다", async () => {
  const { container, title, link, refresh, close } = await mountReview();
  try {
    editTitle(title()!);
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    refresh({ ...detail("a", "first"), version: 2, markdown: "remote body" });
    await vi.waitFor(() => expect(container.textContent).toContain(messages.inbox.conflict));
    expect(title()?.value).toBe("local title");
    expect(registrationButtons(container).length).toBeGreaterThan(0);
    for (const button of registrationButtons(container)) {
      expect(button.disabled).toBe(true);
      button.click();
    }
    link("b").click();
    await vi.waitFor(() => expect(container.querySelector("dialog[open]")?.textContent).toContain(messages.inbox.conflict));
    const save = Array.from(container.querySelectorAll<HTMLButtonElement>("dialog[open] button")).find(button => button.textContent === "저장");
    expect(save?.disabled).toBe(true);
    expect(saveCandidate).not.toHaveBeenCalled();
  } finally {
    close();
  }
});

it("편집 전 재조회는 최신 본문을 보여 주고 서버 충돌 시에는 작성한 내용을 보존한다", async () => {
  const { container, title, refresh, close } = await mountReview();
  try {
    refresh({ ...detail("a", "remote title"), version: 2, markdown: "remote body" });
    await vi.waitFor(() => expect(title()?.value).toBe("remote title"));
    expect(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="본문"]')?.value).toBe("remote body");
    editTitle(title()!);
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    saveCandidate.mockRejectedValueOnce(new AppError(412, "stale_version", ""));
    registrationButtons(container)[0]!.click();
    await vi.waitFor(() => expect(container.textContent).toContain(messages.inbox.conflict));
    expect(saveCandidate).toHaveBeenCalledWith("a", 2, { title: "local title", type: "decision" });
    expect(title()?.value).toBe("local title");
    expect(replace).not.toHaveBeenCalled();
  } finally {
    close();
  }
});

it("직접 유형을 저장하면 작성한 제목을 유지하고 새 버전으로 저장할 수 있다", async () => {
  const { container, title, close } = await mountReview();
  try {
    editTitle(title()!);
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    saveCandidate.mockResolvedValueOnce({ ...detail("a", "first"), version: 2, type: "proposal" });
    const proposal = container.querySelector<HTMLInputElement>('input[value="proposal"]')!;
    proposal.click();
    await vi.waitFor(() => expect(proposal.checked && !proposal.matches(":disabled")).toBe(true));
    expect(title()?.value).toBe("local title");
    expect(container.textContent).not.toContain(messages.inbox.conflict);
    saveCandidate.mockRejectedValueOnce(new AppError(412, "stale_version", ""));
    registrationButtons(container)[0]!.click();
    await vi.waitFor(() => expect(saveCandidate).toHaveBeenLastCalledWith("a", 2, { title: "local title", type: "proposal" }));
  } finally {
    close();
  }
});

it("이동 전 저장 후 다음 후보 로딩 중 돌아오면 내 저장을 충돌로 표시하지 않는다", async () => {
  const { container, title, link, show, close } = await mountReview();
  try {
    editTitle(title()!);
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    saveCandidate.mockResolvedValueOnce({ ...detail("a", "local title"), version: 2 });
    link("b").click();
    const save = () => Array.from(container.querySelectorAll<HTMLButtonElement>("dialog[open] button"))
      .find(button => button.textContent === "저장");
    await vi.waitFor(() => expect(save()?.disabled).toBe(false));
    save()!.click();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/repositories/repo/inbox/group?candidate=b", { scroll: false }));
    show("b");
    await vi.waitFor(() => expect(container.querySelector("section[inert]")).toBeTruthy());
    expect(container.textContent).not.toContain(messages.inbox.conflict);
    link("a").click();
    show("a");
    await vi.waitFor(() => expect(container.querySelector("section[inert]")).toBeNull());
    expect(title()?.value).toBe("local title");
    expect(container.textContent).not.toContain(messages.inbox.conflict);
    expect(registrationButtons(container)[0]?.disabled).toBe(false);
    expect(saveCandidate).toHaveBeenCalledTimes(1);
  } finally {
    close();
  }
});

it.each([false, true])("후보 저장 성공 후 등록만 실패하면 저장된 버전부터 재시도한다 (추가 편집 %s)", async (editAgain) => {
  const { container, title, close } = await mountReview();
  try {
    editTitle(title()!);
    await vi.waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    saveCandidate.mockResolvedValueOnce({ ...detail("a", "local title"), version: 2 });
    registerCandidate.mockRejectedValueOnce(new AppError(503, "unavailable", ""))
      .mockResolvedValueOnce({ documentId: "doc", excludedLinks: 0 });
    registrationButtons(container)[0]!.click();
    const retry = () => Array.from(container.querySelectorAll("button")).find(button => button.textContent === "다시 시도");
    await vi.waitFor(() => expect(retry()?.disabled).toBe(false));
    expect(saveCandidate).toHaveBeenCalledWith("a", 1, { title: "local title", type: "decision" });
    expect(registerCandidate).toHaveBeenCalledWith("a", 2);
    expect(title()?.value).toBe("local title");
    expect(container.textContent).not.toContain(messages.inbox.conflict);
    expect(replace).not.toHaveBeenCalled();
    if (editAgain) {
      const input = title()!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "revised title");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(container.querySelectorAll('[role="alert"]').length).toBe(2));
      saveCandidate.mockResolvedValueOnce({ ...detail("a", "revised title"), version: 3 });
    }
    retry()!.click();
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/repositories/repo/inbox/group?candidate=b"));
    expect(saveCandidate).toHaveBeenCalledTimes(editAgain ? 2 : 1);
    if (editAgain) expect(saveCandidate).toHaveBeenLastCalledWith("a", 2, { title: "revised title", type: "decision" });
    expect(registerCandidate).toHaveBeenCalledTimes(2);
    expect(registerCandidate).toHaveBeenLastCalledWith("a", editAgain ? 3 : 2);
  } finally {
    close();
  }
});

it("lets reviewers cancel or save in place, then confirms skipping the last draft", async () => {
  const { container, title, show, close } = await mountReview();
  const button = (label: string) => Array.from(container.querySelectorAll("button")).find(b => b.textContent === label);
  try {
    expect(container.querySelector("aside")?.textContent).toContain("이 제출의 후보 3개 모두 등록");
    editTitle(title()!);
    await vi.waitFor(() => expect(button("변경 취소")).toBeTruthy());
    button("변경 취소")!.click();
    await vi.waitFor(() => expect(title()?.value).toBe("first"));
    expect(saveCandidate).not.toHaveBeenCalled();
    editTitle(title()!);
    saveCandidate.mockResolvedValueOnce({ ...detail("a", "local title"), version: 2 });
    await vi.waitFor(() => expect(button("후보 저장")).toBeTruthy());
    button("후보 저장")!.click();
    await vi.waitFor(() => expect(button("후보 저장")).toBeUndefined());
    expect(saveCandidate).toHaveBeenCalledOnce();
    expect(registerCandidate).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    show("c");
    await vi.waitFor(() => expect(title()?.value).toBe("third"));
    editTitle(title()!);
    await vi.waitFor(() => expect(button("변경 취소")).toBeTruthy());
    button("건너뛰기")!.click();
    await vi.waitFor(() => expect(container.querySelector("dialog[open]")).toBeTruthy());
    expect(replace).not.toHaveBeenCalled();
    button("변경 버리기")!.click();
    expect(replace).toHaveBeenCalledWith("/repositories/repo/inbox");
  } finally {
    close();
  }
});

it("updates just the origin from the candidate editor", async () => {
  const { container, close } = await mountReview();
  try {
    saveCandidate.mockResolvedValueOnce({ ...detail("a", "first"), agent: "codex", originProvider: "chatgpt", version: 2 });
    container.querySelector<HTMLButtonElement>('button[aria-label="출처 변경"]')!.click();
    await vi.waitFor(() => {
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(el => el.textContent === "ChatGPT");
      expect(option).toBeTruthy();
      option!.click();
    });
    await vi.waitFor(() => expect(saveCandidate).toHaveBeenCalledWith("a", 1, { originProvider: "chatgpt" }));
    await vi.waitFor(() => expect(container.textContent).toContain("기록 도구: Codex"));
  } finally {
    close();
  }
});
