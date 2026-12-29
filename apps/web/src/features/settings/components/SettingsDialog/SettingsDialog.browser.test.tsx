import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { afterAll, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { NavRail } from "@/components/layout/NavRail/NavRail";
import { plansApi } from "@/features/plans/api";
import { translator } from "@/i18n/messages";
import "@/styles/globals.scss";
import { SettingsDialog } from "./SettingsDialog";

vi.hoisted(() => { vi.stubGlobal("process", { env: { NODE_ENV: "test" } }); });
afterAll(() => { vi.unstubAllGlobals(); });
vi.mock("next/navigation", () => ({
  usePathname: () => "/home", useParams: () => ({}), useSearchParams: () => new URLSearchParams(location.search),
}));
vi.mock("next/image", () => ({ __esModule: true, default: () => null }));
vi.mock("next/link", () => ({ __esModule: true, default: () => null }));
vi.mock("@/features/repositories/components/CreateDialog/CreateProvider", () => ({ useCreateDialog: () => ({ active: false }) }));
vi.mock("@/features/repository/hooks/use-last-repository", () => ({ useLastRepository: () => ({ href: "/repositories" }) }));
vi.mock("@/features/review/hooks/use-review", () => ({ useAllSubmissions: () => ({ isError: false }) }));
vi.mock("@/features/settings/use-sign-out", () => ({ useSignOut: () => ({}) }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "member" }) }));
vi.mock("@/features/analytics/use-account-analytics", () => ({ useAccountAnalytics: () => true }));
vi.mock("@/features/analytics/screen", () => ({ useScreenActivity: vi.fn() }));
vi.mock("@/features/plans/api", () => ({ plansApi: { read: vi.fn(), request: vi.fn(), cancel: vi.fn() } }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: translator("ko") }) }));

const button = (name: string) => page.getByRole("button", { name, exact: true });

it("프로필 메뉴에서 요금제를 열고 설정창 안에서 출시 알림을 신청하고 취소한다", async () => {
  const original = location.href;
  const client = new QueryClient();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const closeDrawer = vi.fn();
  const data = { masked_email: null, document_count: 10, document_limit: 100, history_limit: 3 };
  vi.mocked(plansApi.read).mockResolvedValue(data);
  const request = Promise.withResolvers<Awaited<ReturnType<typeof plansApi.request>>>();
  const cancel = Promise.withResolvers<typeof data>();
  vi.mocked(plansApi.request).mockReturnValue(request.promise);
  vi.mocked(plansApi.cancel).mockReturnValue(cancel.promise);
  try {
    root.render(<NavRail initial="A" onAction={closeDrawer} />);
    await button("프로필 메뉴").click();
    await button("요금제").click();
    expect(new URL(location.href).searchParams.get("settings")).toBe("plan");
    expect(closeDrawer).toHaveBeenCalledOnce();
    await expect.element(button("프로필 메뉴")).toHaveAttribute("aria-expanded", "false");
    root.render(<QueryClientProvider client={client}><SettingsDialog /></QueryClientProvider>);
    await expect.element(page.getByRole("heading", { name: "요금제", exact: true })).toBeVisible();
    const personal = page.getByRole("article", { name: "개인" });
    await expect.element(personal).toBeVisible();
    const free = page.getByRole("article", { name: "무료" });
    expect(personal.element().getBoundingClientRect().top === free.element().getBoundingClientRect().top)
      .toBe(window.innerWidth >= 768);
    const dialog = document.querySelector("dialog")!;
    expect(dialog.querySelector("dialog")).toBeNull();
    expect(personal.element().getBoundingClientRect().right).toBeLessThanOrEqual(dialog.getBoundingClientRect().right);
    await page.getByRole("combobox").selectOptions(page.getByRole("option", { name: "무료로 충분해요" }));
    await button("출시 알림 신청하기").click();
    await expect.element(page.getByRole("textbox")).toHaveFocus();
    await button("요금제 비교로 돌아가기").click();
    await expect.element(button("출시 알림 신청하기")).toHaveFocus();
    await expect.element(page.getByRole("combobox")).toHaveValue("free_enough");
    await button("출시 알림 신청하기").click();
    await page.getByRole("textbox").fill("test@example.org");
    await page.getByRole("checkbox", { name: /개인정보 수집/ }).click();
    await page.getByRole("checkbox", { name: /광고성 이메일/ }).click();
    await button("출시 알림 신청").click();
    await expect.element(button("닫기")).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(new URL(location.href).searchParams.get("settings")).toBe("plan");
    expect(plansApi.request).toHaveBeenCalledWith("settings", expect.objectContaining({ email: "test@example.org" }));
    request.resolve({ ...data, masked_email: "t***@example.org" });
    await expect.element(page.getByRole("status")).toHaveFocus();
    await button("알림 신청 취소").click();
    await expect.element(button("닫기")).toBeDisabled();
    expect(plansApi.cancel).toHaveBeenCalledWith("settings");
    cancel.resolve(data);
    await expect.element(page.getByRole("status")).toHaveTextContent("신청을 취소하고 알림용 이메일을 삭제했어요.");
    await expect.element(page.getByRole("status")).toHaveFocus();
    await expect.element(button("닫기")).toBeEnabled();
  } finally {
    root.unmount();
    container.remove();
    client.clear();
    history.replaceState(null, "", original);
  }
});
