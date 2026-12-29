import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import { commands, page, server } from "vitest/browser";
import { translator } from "@/i18n/messages";
import { copyText } from "@/lib/copy-text";
import { AppError } from "@/lib/http/app-error";
import "@/styles/globals.scss";
import { connectApi } from "../../api";
import { CLI_ENTRY_STORAGE_KEY } from "../../model/cli-entry";
import type { ClientRequest } from "../../model/consent";
import { DeviceApprovalBootstrap } from "./DeviceApprovalBootstrap";

vi.mock("next/image", () => ({ __esModule: true, default: () => null }));
vi.mock("next/link", () => ({ __esModule: true, default: () => null }));
vi.mock("@/features/session/SessionProvider", () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({ id: "user", displayName: "테스트", email: "user@example.com" }),
}));
vi.mock("@/features/repositories/hooks/use-repositories", () => ({
  useRepositories: () => ({ isSuccess: true, data: [{ id: "repo", name: "Project" }] }),
}));
vi.mock("@/features/settings/api", () => ({ logout: vi.fn() }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: translator("ko") }) }));
vi.mock("@/lib/copy-text", () => ({ copyText: vi.fn() }));
vi.mock("../../api", () => ({ connectApi: { lookupDevice: vi.fn(), lookupLoopback: vi.fn(), decideDevice: vi.fn() } }));

const request: ClientRequest = {
  requestId: "3cd3df50-5d80-4868-b51c-fb63035ba35b", client: { kind: "cli", name: "Crowdians CLI" },
  repositoryScope: "account", repositoryId: null, targetRepositoryId: null,
  scopes: ["documents:read"], expiresAt: "2099-01-01T00:00:00Z",
};
const expired = new AppError(400, "expired_token", "");
const button = (name: string) => page.getByRole("button", { name, exact: true });
const click = (name: string) => server.config.name === "touch" ? commands.tapButton(name) : button(name).click();
let open: (fragment: string) => void;

beforeEach(() => {
  vi.resetAllMocks();
  const originalUrl = location.href;
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  open = fragment => {
    history.replaceState(history.state, "", "/cli/authorize#" + fragment);
    root.render(<QueryClientProvider client={client}><DeviceApprovalBootstrap pendingProfile={false} /></QueryClientProvider>);
  };
  return () => {
    root.unmount();
    container.remove();
    client.clear();
    sessionStorage.removeItem(CLI_ENTRY_STORAGE_KEY);
    history.replaceState(history.state, "", originalUrl);
  };
});

it("로컬 요청이 만료되면 로그인 명령만 복사하고 복사가 차단되면 직접 복사할 수 있다", async () => {
  vi.mocked(connectApi.lookupLoopback).mockRejectedValue(expired);
  vi.mocked(copyText).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  open("request_id=" + request.requestId);
  await expect.element(button("복사")).toBeVisible();
  await click("복사");
  await expect.element(page.getByRole("status")).toHaveTextContent("복사에 실패했어요. 직접 선택해 복사해 주세요.");
  await expect.element(page.getByText("crowdians login", { exact: true })).toBeVisible();
  await click("복사");
  await expect.element(page.getByRole("status")).toHaveTextContent("복사됨");
  expect(vi.mocked(copyText).mock.calls).toEqual([["crowdians login"], ["crowdians login"]]);
  expect(connectApi.lookupLoopback).toHaveBeenCalledTimes(1);
});

it.each(["직접 입력", "구버전 링크"])("%s 만료 후 새 코드만 조회하고 다시 승인받는다", async mode => {
  const lookup = vi.mocked(connectApi.lookupDevice);
  if (mode === "직접 입력") lookup.mockRejectedValueOnce(expired);
  else lookup.mockResolvedValueOnce({ ...request, expiresAt: "2000-01-01T00:00:00Z" });
  lookup.mockResolvedValueOnce(request);
  open(mode === "직접 입력" ? "device" : "user_code=ABCD-2345");
  const input = page.getByRole("textbox", { name: "확인 코드" });
  if (mode === "직접 입력") {
    await input.fill("ABCD-2345");
    await click("계속");
  }
  await expect.element(button("새 코드 입력")).toBeVisible();
  await click("새 코드 입력");
  await expect.element(input).toHaveValue("");
  await expect.element(button("계속")).toBeDisabled();
  expect(sessionStorage.getItem(CLI_ENTRY_STORAGE_KEY)).toBeNull();
  expect(location.hash).toBe("");
  expect(lookup).toHaveBeenCalledTimes(1);
  await input.fill("EFGH-6789");
  await click("계속");
  await expect.element(button("승인하기")).toBeEnabled();
  expect(lookup.mock.calls).toEqual([["ABCD-2345"], ["EFGH-6789"]]);
  expect(connectApi.decideDevice).not.toHaveBeenCalled();
});

it("CLI 범위에 저장소가 없으면 접거나 승인할 수 없다", async () => {
  vi.mocked(connectApi.lookupLoopback).mockResolvedValueOnce({
    ...request, scopes: ["documents:read", "repositories:create"],
  });
  open("request_id=" + request.requestId);
  await click("변경");
  await page.getByRole("radio", { name: "선택한 저장소만" }).click();
  await expect.element(button("접기")).toBeDisabled();
  await expect.element(button("승인하기")).toBeDisabled();
  await expect.element(page.getByRole("checkbox")).toBeDisabled();
  await page.getByRole("radio", { name: /모든 저장소/ }).click();
  await click("접기");
  await expect.element(button("변경")).toBeVisible();
  await expect.element(button("승인하기")).toBeEnabled();
});
