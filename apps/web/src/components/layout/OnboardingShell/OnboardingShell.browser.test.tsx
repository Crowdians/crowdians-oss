import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { commands, page, server } from "vitest/browser";
import { connectApi } from "@/features/connect/api";
import { onboardingApi } from "@/features/onboarding/api";
import { CliConnectionStatus } from "@/features/onboarding/components/ConnectGuide/CliConnectionStatus";
import { ProfileForm } from "@/features/onboarding/components/ProfileForm/ProfileForm";
import { logout } from "@/features/settings/api";
import { translator } from "@/i18n/messages";
import { AppError } from "@/lib/http/app-error";
import "@/styles/globals.scss";
import { OnboardingShell } from "./OnboardingShell";

vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });

vi.mock("@/features/session/SessionProvider", () => {
  const useSession = () => ({ id: "user", email: null, hasPassword: true, providers: ["google"] });
  return { useSession, useOptionalSession: useSession };
});
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("@/features/onboarding/api", () => ({
  onboardingApi: {
    checkPending: vi.fn(),
    cancelPending: vi.fn(),
    saveProfile: vi.fn(),
  },
}));
vi.mock("@/features/settings/api", () => ({ logout: vi.fn(), withdraw: vi.fn() }));
vi.mock("@/features/session/api", () => ({ fetchCliSession: vi.fn() }));
vi.mock("@/features/connect/api", () => ({ connectApi: { getConnections: vi.fn() } }));
vi.mock("@/features/repository/hooks/use-repository", () => ({
  useRepository: (id: string) => ({ data: { id, name: "테스트 저장소" }, isPending: false, isError: false }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/image", () => ({ __esModule: true, default: () => null }));
vi.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

const button = (name: string) => page.getByRole("button", { name, exact: true });
const click = async (name: string) => (server.config.name === "touch" ? commands.tapButton(name) : button(name).click());
let render: (node: ReactNode) => void;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  document.cookie = "csrfToken=browser-test-token; path=/";
  vi.mocked(onboardingApi.checkPending).mockResolvedValue(true);
  vi.mocked(connectApi.getConnections).mockResolvedValue({ mcpServerUrl: null, githubLogin: null, clients: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  render = (node) => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  return () => {
    root.unmount();
    container.remove();
    client.clear();
  };
});

it("가입 저장이 진행 중일 때 왼쪽 상단 로고 버튼을 비활성화한다", async () => {
  const pendingSave = deferred<boolean>();
  vi.mocked(onboardingApi.saveProfile).mockReturnValue(pendingSave.promise);

  render(
    <OnboardingShell step={1} pendingSignup illustration={null}>
      <ProfileForm />
    </OnboardingShell>,
  );

  await expect.element(button("Crowdians 홈")).toBeEnabled();
  await page.getByPlaceholder("2~12자로 입력해주세요").fill("테스트유저");
  await page.getByRole("combobox", { name: "출생 연도" }).click();
  await page.getByRole("option", { name: "2000년" }).click();
  await page.getByRole("combobox", { name: "출생 월" }).click();
  await page.getByRole("option", { name: "5월" }).click();
  await page.getByLabelText("출생 일").fill("15");

  await click("저장하고 다음");

  await expect.element(button("Crowdians 홈")).toBeDisabled();
  expect(onboardingApi.cancelPending).not.toHaveBeenCalled();

  pendingSave.reject(new AppError(500, "server_error", "failed"));
  await expect.element(button("Crowdians 홈")).toBeEnabled();
});

it("로고 이탈 중에는 ProfileForm 입력·버튼과 popstate 뒤로가기를 차단한다", async () => {
  const pendingCancel = deferred<void>();
  vi.mocked(onboardingApi.cancelPending).mockReturnValue(pendingCancel.promise);

  render(
    <OnboardingShell step={1} pendingSignup illustration={null}>
      <ProfileForm />
    </OnboardingShell>,
  );

  await expect.element(button("Crowdians 홈")).toBeEnabled();
  await click("Crowdians 홈");

  await expect.element(button("Crowdians 홈")).toBeDisabled();
  await expect.element(button("취소")).toBeDisabled();
  await expect.element(button("저장하고 다음")).toBeDisabled();
  await expect.element(page.getByPlaceholder("2~12자로 입력해주세요")).toBeDisabled();

  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(onboardingApi.cancelPending).toHaveBeenCalledTimes(1);

  pendingCancel.reject(new AppError(503, "unavailable", "unavailable"));
  await expect.element(page.getByRole("alert")).toHaveTextContent("요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요");
  await expect.element(button("Crowdians 홈")).toBeEnabled();
});

it("4단계 CLI 폴링 중 로고로 로그아웃을 시작하면 focus 재조회를 멈추고 실패 시 오류를 표시한다", async () => {
  const pendingLogout = deferred<void>();
  vi.mocked(logout).mockReturnValue(pendingLogout.promise);

  render(
    <OnboardingShell step={4} illustration={null}>
      <CliConnectionStatus repositoryId="3cd3df50-5d80-4868-b51c-fb63035ba35b" />
    </OnboardingShell>,
  );

  await expect.poll(() => vi.mocked(connectApi.getConnections).mock.calls.length).toBeGreaterThanOrEqual(1);
  const callsBeforeLeave = vi.mocked(connectApi.getConnections).mock.calls.length;

  await click("Crowdians 홈");
  await expect.element(button("Crowdians 홈")).toBeDisabled();

  window.dispatchEvent(new Event("focus"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(vi.mocked(connectApi.getConnections).mock.calls.length).toBe(callsBeforeLeave);

  pendingLogout.reject(new AppError(500, "server_error", "failed"));
  await expect.element(page.getByRole("alert")).toHaveTextContent("로그아웃하지 못했어요. 다시 시도해 주세요.");
  await expect.element(button("Crowdians 홈")).toBeEnabled();
});
