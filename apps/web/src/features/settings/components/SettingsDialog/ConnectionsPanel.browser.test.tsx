import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { commands, page, server, userEvent } from "vitest/browser";
import { connectApi } from "@/features/connect/api";
import type { ConnectedApp } from "@/features/connect/model/types";
import { translator } from "@/i18n/messages";
import "@/styles/globals.scss";
import { SettingsDialog } from "./SettingsDialog";

// Next.js가 빌드 시 치환하는 환경 변수에 실제 환경 값을 넘기지 않는다.
vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("settings=connections") }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "test" }) }));
vi.mock("@/features/repositories/components/CreateDialog/CreateProvider", () => ({ useCreateDialog: () => ({}) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: translator("ko") }) }));
vi.mock("@/features/connect/api", () => ({ connectApi: { getConnections: vi.fn(), updateClient: vi.fn(), revokeClient: vi.fn() } }));
vi.mock("@/features/repositories/api", () => ({
  repositoriesApi: { list: async () => [{ id: "a", name: "QA" }, { id: "b", name: "기획" }] },
}));

const single: ConnectedApp = {
  id: "first", name: "Antigravity", kind: "mcp", identity: { name: "Antigravity", key: "antigravity" },
  repositoryScope: "repository", repositoryId: "a", repositoryIds: [], scopes: ["documents:read"],
  renewable: false, createdAt: "", expiresAt: "", lastReadAt: null, lastRecordAt: null, readCount: 0,
};
const multiple: ConnectedApp = {
  ...single, scopes: ["candidates:submit"], id: "second", name: "Assistant", identity: { name: "Assistant", key: null },
  repositoryScope: "selected", repositoryId: null, repositoryIds: ["b", "a"],
};
const touch = server.config.name === "touch";

beforeEach(() => {
  vi.mocked(connectApi.getConnections).mockResolvedValue({
    clients: [single, multiple, { ...multiple, id: "cli", name: "Crowdians CLI", kind: "cli", identity: undefined, repositoryIds: ["b"] }], githubLogin: null, mcpServerUrl: null,
  });
  vi.mocked(connectApi.revokeClient).mockClear();
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  root.render(<QueryClientProvider client={client}><SettingsDialog /></QueryClientProvider>);
  return () => {
    root.unmount();
    container.remove();
    client.clear();
  };
});

it("탭하거나 클릭한 앱의 해제 확인 화면에서 취소하면 연결을 유지한다", async () => {
  const name = "연결됨 · 연결 해제 · Assistant";
  const action = page.getByRole("button", { name });
  await expect.element(action).toBeVisible();
  expect(matchMedia("(hover: none)").matches).toBe(touch);
  if (touch) {
    expect(action.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  } else {
    await expect.element(action.getByText("연결됨")).toBeVisible();
    await action.hover();
  }
  await expect.element(action.getByText("연결 해제")).toBeVisible();
  if (touch) await commands.tapButton(name);
  else await action.click();
  await expect.element(page.getByRole("heading", { name: "Assistant · 연결을 해제할까요?" })).toBeVisible();
  await page.getByRole("button", { name: "취소" }).click();
  await expect.element(action).toBeVisible();
  expect(connectApi.revokeClient).not.toHaveBeenCalled();
});

it("짧은 저장소 이름의 왼쪽에 목록을 맞추고 선택한 저장소를 모두 표시한다", async () => {
  const trigger = page.getByRole("button", { name: "허용한 저장소 · QA" });
  await trigger.click();
  const popup = page.getByRole("dialog", { name: "허용한 저장소 · QA" });
  await expect.element(popup).toBeVisible();
  const bounds = popup.element().getBoundingClientRect();
  expect(bounds.left).toBeCloseTo(trigger.element().getBoundingClientRect().left, 0);
  expect(bounds.right).toBeLessThanOrEqual(innerWidth);
  await expect.element(popup.getByRole("listitem")).toHaveTextContent("QA");
  await userEvent.keyboard("{Escape}");
  await expect.element(trigger).toHaveFocus();

  const summary = "허용한 저장소 · 기획 외 1개";
  await page.getByRole("button", { name: summary }).click();
  const list = page.getByRole("dialog", { name: summary }).getByRole("listitem");
  await expect.element(list.first()).toBeVisible();
  expect(list.elements().map(item => item.textContent)).toEqual(["기획", "QA"]);
});

it("연결 상태와 해제 문구의 불투명도가 입력 방식에 따라 바뀐다", async () => {
  const action = page.getByRole("button", { name: "연결됨 · 연결 해제 · Antigravity" });
  await expect.element(action).toBeVisible();
  // 같은 위치에 겹친 두 문구는 opacity가 0이어도 레이아웃에 남는다.
  const opacity = (text: string) => getComputedStyle(action.getByText(text, { exact: true }).element()).opacity;
  function expectDisconnect(shown: boolean) {
    expect(opacity("연결 해제")).toBe(shown ? "1" : "0");
    expect(opacity("연결됨")).toBe(shown ? "0" : "1");
  }

  expectDisconnect(touch);
  if (touch) return;
  await action.hover();
  expectDisconnect(true);
  const trigger = page.getByRole("button", { name: "허용한 저장소 · QA" });
  await trigger.hover();
  expectDisconnect(false);
  trigger.element().focus();
  await userEvent.tab({ shift: true });
  await expect.element(action).toHaveFocus();
  expectDisconnect(true);
});

it("MCP 편집은 제출 권한을 확인하고 저장 실패 후 다시 저장해 목록을 갱신한다", async () => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Antigravity 연결 편집").click();
  expect(page.getByRole("radio", { name: "간편 기록" }).elements()).toHaveLength(0);
  await button("취소").click();
  await button("Assistant 연결 편집").click();
  await page.getByRole("radio", { name: "간편 기록" }).click();
  await expect.element(button("저장")).toBeDisabled();
  await expect.element(page.getByText(/앱에서 연결을 새로고침/)).toBeVisible();
  await page.getByRole("combobox", { name: "저장소 선택" }).click();
  await page.getByRole("option", { name: "기획" }).click();
  await userEvent.keyboard("{Escape}");
  await page.getByRole("radio", { name: "기본 기록" }).click();
  await page.getByRole("radio", { name: "간편 기록" }).click();
  vi.mocked(connectApi.updateClient).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
  await button("저장").click();
  await expect.element(page.getByRole("alert")).toBeVisible();
  const calls = vi.mocked(connectApi.getConnections).mock.calls.length;
  await button("저장").click();
  await expect.element(button("Assistant 연결 편집")).toBeVisible();
  expect(connectApi.updateClient).toHaveBeenLastCalledWith("second", {
    repository_ids: ["a"], quick_record_repository_id: "a",
  });
  expect(vi.mocked(connectApi.getConnections).mock.calls.length).toBeGreaterThan(calls);
  expect(connectApi.revokeClient).not.toHaveBeenCalled();
});

it("CLI는 기록 방식 없이 변경한 범위만 전송한다", async () => {
  await page.getByRole("button", { name: "Crowdians CLI 연결 편집" }).click();
  expect(page.getByRole("radio", { name: "간편 기록" }).elements()).toHaveLength(0);
  await page.getByRole("radio", { name: "모든 저장소" }).click();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Crowdians CLI 연결 편집" })).toBeVisible();
  expect(connectApi.updateClient).toHaveBeenLastCalledWith("cli", { repository_scope: "account" });
});
