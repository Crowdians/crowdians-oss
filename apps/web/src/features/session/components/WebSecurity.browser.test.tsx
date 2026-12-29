import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { commands, page, server } from "vitest/browser";
import { AccountPanel } from "@/features/settings/components/SettingsDialog/AccountPanel";
import { UsagePanel } from "@/features/settings/components/SettingsDialog/UsagePanel";
import { documentsApi } from "@/features/documents/api";
import { repositoriesApi } from "@/features/repositories/api";
import { RepositorySettings } from "@/features/repository/components/RepositorySettings/RepositorySettings";
import { changePassword, logout, withdraw } from "@/features/settings/api";
import { translator } from "@/i18n/messages";
import { AppError } from "@/lib/http/app-error";
import "@/styles/globals.scss";
import { securityApi, type WebSession } from "../security-api";
import { LoginNotice } from "./LoginNotice";

vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });
vi.mock("@/features/session/SessionProvider", () => {
  const useSession = () => ({ id: "user", email: null, hasPassword: true, providers: ["github"] });
  return { useSession, useOptionalSession: useSession };
});
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("../security-api", () => ({
  securityApi: { sessions: vi.fn(), revoke: vi.fn(), notice: vi.fn(), acknowledge: vi.fn(), password: vi.fn(), social: vi.fn() },
}));
vi.mock("@/features/settings/api", () => ({ withdraw: vi.fn(), logout: vi.fn(), changePassword: vi.fn() }));
vi.mock("@/features/documents/api", () => ({
  documentsApi: { previewPurgeAll: vi.fn(), purgeAll: vi.fn(), deleted: vi.fn(), purge: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("@/features/repositories/api", () => ({ repositoriesApi: { remove: vi.fn() } }));
vi.mock("@/features/documents/components/DocumentTabs/DocumentTabsProvider", () => ({
  useDocumentTabs: () => ({ workspace: { closeAll: vi.fn() } }),
}));
vi.mock("@/features/repository/hooks/use-repository", () => ({
  useRepository: () => ({ data: { id: "repo", name: "Team", visibility: "private", startDocumentId: null } }),
  usePanelDocuments: () => ({ data: [] }),
}));
vi.mock("@/features/home/hooks/use-home", () => ({
  useHome: () => ({
    data: {
      storage: { usedBytes: 1000, limitBytes: 5000, deletedDocuments: 1, deletedRepositories: 0,
        breakdown: { current: 0, history: 0, inbox: 0, restorable: 1000 } },
      documents: { count: 103, limit: 100 },
      agentReads: { used: 0, limit: 20 },
    },
    refetch: vi.fn(),
  }),
}));

const mine: WebSession = {
  id: "first", current: true, device: "Safari · macOS", createdAt: "2026-12-20T01:00:00Z", lastActiveAt: "2026-12-20T02:00:00Z",
};
const remote = { ...mine, id: "remote", current: false, device: "Chrome · Windows" };
const required = new AppError(403, "reauthentication_required", "");
const button = (name: string) => page.getByRole("button", { name, exact: true });
const click = async (name: string) => server.config.name === "touch" ? commands.tapButton(name) : button(name).click();
let render: (node: ReactNode) => void;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(securityApi.sessions).mockResolvedValue([mine, remote]);
  vi.mocked(securityApi.notice).mockResolvedValue(remote);
  vi.mocked(securityApi.revoke).mockResolvedValue(undefined);
  vi.mocked(securityApi.acknowledge).mockResolvedValue(undefined);
  vi.mocked(securityApi.password).mockResolvedValue(undefined);
  vi.mocked(documentsApi.deleted).mockResolvedValue([{
    documentId: "doc", title: "Draft", deletedAt: "2026-12-20T00:00:00Z", expiresAt: "2026-12-27T00:00:00Z",
  }]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  render = node => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  return () => { root.unmount(); container.remove(); client.clear(); };
});

it("explains a blocked password in account settings and allows a new choice", async () => {
  vi.mocked(changePassword).mockRejectedValueOnce(new AppError(422, "password_blocked", ""));
  render(<AccountPanel onBusyChange={vi.fn()} />);
  await click("비밀번호 변경");
  await page.getByLabelText("현재 비밀번호").fill(crypto.randomUUID());
  const submit = async () => {
    const next = crypto.randomUUID();
    await page.getByLabelText("새 비밀번호 (8~256자)").fill(next);
    await page.getByLabelText("새 비밀번호 확인").fill(next);
    await click("비밀번호 변경");
  };
  await submit();
  await expect.element(page.getByRole("alert")).toHaveTextContent(
    "너무 흔하거나 유출된 비밀번호, 서비스 이름과 비슷한 비밀번호는 사용할 수 없어요. 다른 비밀번호를 입력해 주세요.",
  );
  await expect.element(button("비밀번호 변경")).toBeEnabled();
  await submit();
  await expect.element(page.getByText("비밀번호를 변경했어요.")).toBeVisible();
  expect(changePassword).toHaveBeenCalledTimes(2);
});

it("marks this device and confirms a remote logout before refreshing the list", async () => {
  render(<AccountPanel onBusyChange={vi.fn()} />);
  await expect.element(page.getByText("현재 기기")).toBeVisible();
  await expect.element(button("Safari · macOS 로그아웃")).not.toBeInTheDocument();
  await click("Chrome · Windows 로그아웃");
  await click("취소");
  expect(securityApi.revoke).not.toHaveBeenCalled();
  await click("Chrome · Windows 로그아웃");
  vi.mocked(securityApi.sessions).mockResolvedValue([mine]);
  await click("로그아웃 확인");
  await expect.element(page.getByText("선택한 기기에서 로그아웃했어요.")).toBeVisible();
  expect(vi.mocked(securityApi.revoke).mock.calls[0]?.[0]).toBe("remote");
  await expect.element(button("Chrome · Windows 로그아웃")).not.toBeInTheDocument();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
});

it.each(["remote", "all"])("requires a new confirmation after separate proof for %s logout", async target => {
  vi.mocked(securityApi.revoke).mockRejectedValueOnce(required);
  vi.mocked(logout).mockRejectedValueOnce(required);
  render(<AccountPanel onBusyChange={vi.fn()} />);
  const remoteOnly = target === "remote";
  const open = remoteOnly ? "Chrome · Windows 로그아웃" : "전체 로그아웃";
  await click(open);
  await click(remoteOnly ? "로그아웃 확인" : "전체 로그아웃");
  await expect.element(page.getByText("본인 확인 후 10분 동안 다른 기기나 모든 기기에서 로그아웃할 수 있어요.")).toBeVisible();
  await expect.element(button("GitHub 계정으로 확인")).toBeVisible();
  await page.getByLabelText("현재 비밀번호").fill("sample");
  await click("본인 확인");
  await expect.element(page.getByText("본인 확인을 마쳤어요.")).toBeVisible();
  await click("돌아가기");
  await expect.element(button(open)).toBeVisible();
  expect(securityApi.revoke).toHaveBeenCalledTimes(remoteOnly ? 1 : 0);
  expect(logout).toHaveBeenCalledTimes(remoteOnly ? 0 : 1);
  if (remoteOnly) await expect.element(button("로그아웃 확인")).not.toBeInTheDocument();
});

it("keeps a new browser alert until it is acknowledged", async () => {
  const review = vi.fn();
  render(<LoginNotice onReview={review} />);
  await expect.element(page.getByText("새 브라우저에서 로그인했어요.")).toBeVisible();
  await click("기기 확인");
  expect(review).toHaveBeenCalledTimes(1);
  expect(securityApi.acknowledge).not.toHaveBeenCalled();
  vi.mocked(securityApi.notice).mockResolvedValue(null);
  await click("확인했어요");
  await expect.element(page.getByText("새 브라우저에서 로그인했어요.")).not.toBeInTheDocument();
  expect(vi.mocked(securityApi.acknowledge).mock.calls[0]?.[0]).toBe("remote");
});

it("does not retry account deletion after verification and clears the password field", async () => {
  vi.mocked(withdraw).mockRejectedValue(required);
  vi.mocked(securityApi.password).mockRejectedValueOnce(new AppError(403, "invalid_current_password", ""));
  render(<AccountPanel onBusyChange={vi.fn()} />);
  await click("회원 탈퇴");
  await expect.element(page.getByRole("heading", { name: "정말 탈퇴하시겠어요?" })).toBeVisible();
  await click("회원 탈퇴");
  await expect.element(button("GitHub 계정으로 확인")).toBeVisible();
  const field = page.getByLabelText("현재 비밀번호");
  await field.fill("sample");
  await click("본인 확인");
  await expect.element(page.getByText("현재 비밀번호를 확인해 주세요.")).toBeVisible();
  expect((field.element() as HTMLInputElement).value.length).toBe(0);
  await field.fill("sample");
  await click("본인 확인");
  await expect.element(page.getByText("본인 확인을 마쳤어요.")).toBeVisible();
  await click("돌아가기");
  await expect.element(button("회원 탈퇴")).toBeVisible();
  expect(withdraw).toHaveBeenCalledTimes(1);
});

it("requires a fresh preview after the bulk delete proof expires", async () => {
  const snapshot = { deletedDocuments: 1, deletedRepositories: 0, restorableBytes: 1000, etag: '"before"' };
  vi.mocked(documentsApi.previewPurgeAll).mockResolvedValue(snapshot);
  vi.mocked(documentsApi.purgeAll).mockRejectedValueOnce(required);
  render(<UsagePanel onBusyChange={vi.fn()} />);
  await click("모두 비우기");
  await expect.element(page.getByRole("heading", { name: "삭제한 문서와 저장소를 모두 비울까요?" })).toBeVisible();
  await click("모두 비우기");
  await page.getByLabelText("현재 비밀번호").fill("sample");
  await click("본인 확인");
  await click("돌아가기");
  await expect.element(button("모두 비우기")).toBeVisible();
  await expect.element(button("요금제 미리보기")).not.toBeInTheDocument();
  vi.mocked(documentsApi.previewPurgeAll).mockResolvedValue({ ...snapshot, deletedDocuments: 2, etag: '"after"' });
  await click("모두 비우기");
  await expect.element(page.getByText("문서 2개 · 저장소 0개 · 1 KB")).toBeVisible();
  expect(documentsApi.purgeAll).toHaveBeenCalledTimes(1);
  expect(documentsApi.previewPurgeAll).toHaveBeenCalledTimes(2);
});

it.each([
  ["저장소 삭제", "저장소 삭제"],
  ["Draft 완전히 삭제", "완전히 삭제"],
])("repository proof never replays %s", async (entry, confirm) => {
  vi.mocked(repositoriesApi.remove).mockRejectedValueOnce(required);
  vi.mocked(documentsApi.purge).mockRejectedValueOnce(required);
  render(<RepositorySettings repositoryId="repo" />);
  await click(entry);
  const dialog = page.getByRole("dialog");
  await expect.element(dialog).toBeVisible();
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await page.getByLabelText("현재 비밀번호").fill("sample");
  await click("본인 확인");
  await click("돌아가기");
  await expect.element(button(entry)).toBeVisible();
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(repositoriesApi.remove).toHaveBeenCalledTimes(entry === "저장소 삭제" ? 1 : 0);
  expect(documentsApi.purge).toHaveBeenCalledTimes(entry === "저장소 삭제" ? 0 : 1);
});

it("repository proof result belongs to the open account dialog", async () => {
  const initial = window.location.href;
  const next = new URL(initial);
  next.searchParams.set("settings", "account");
  next.searchParams.set("reauth", "complete");
  window.history.replaceState(null, "", next);
  try {
    render(<>
      <RepositorySettings repositoryId="repo" />
      <section aria-label="계정 설정"><AccountPanel onBusyChange={vi.fn()} /></section>
    </>);
    const panel = page.getByRole("region", { name: "계정 설정" });
    await expect.element(panel.getByText(/본인 확인을 마쳤어요/)).toBeVisible();
    expect(new URL(window.location.href).searchParams.has("reauth")).toBe(false);
  } finally {
    window.history.replaceState(null, "", initial);
  }
});
