import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MutationObserver, QueryClient, onlineManager, type MutationObserverOptions } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AccountChoice, ConsentState } from "./api";
import { HomeConsent } from "./HomeConsent";

const state = vi.hoisted(() => ({
  decided: false, put: vi.fn(), pending: Promise.resolve(),
  observer: undefined as MutationObserver<ConsentState, Error, AccountChoice> | undefined,
  retry: vi.fn(), dismiss: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/http/client", () => ({ browserClient: { put: state.put } }));
vi.mock("./notice", () => ({ noticeReady: true, contact: "privacy@posthog.com", retentionMonths: 12 }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "member" }) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: (s: string) => s }) }));
vi.mock("@tanstack/react-query", async importOriginal => ({
  ...await importOriginal<typeof import("@tanstack/react-query")>(),
  useQueryClient: () => ({ setQueryData: (_key: string[], data: ConsentState) => { state.decided = data.decided; } }),
  useQuery: () => ({ data: state }),
  useMutation(options: MutationObserverOptions<ConsentState, Error, AccountChoice>) {
    const observer = state.observer ??= new MutationObserver(new QueryClient(), options);
    return {
      ...observer.getCurrentResult(),
      mutate(choice: AccountChoice) {
        state.pending = observer.mutate(choice).then(() => {}, () => {});
      },
    };
  },
}));

vi.mock("@/components/ui/Toast/Toast", async importOriginal => {
  const { Toast } = await importOriginal<typeof import("@/components/ui/Toast/Toast")>();
  return { Toast(props: Parameters<typeof Toast>[0]) {
    const action = props.action as ReactElement<{ onClick: () => void }>;
    state.retry = vi.fn(action.props.onClick);
    state.dismiss = vi.fn(props.onClose);
    return Toast(props);
  } };
});

vi.mock("./ConsentPrompt", async importOriginal => {
  const { ConsentPrompt } = await importOriginal<typeof import("./ConsentPrompt")>();
  return { ConsentPrompt(props: Parameters<typeof ConsentPrompt>[0]) {
    state.save = vi.fn(props.onSave);
    return ConsentPrompt(props);
  } };
});
const declined = { collection: false, transfer: false };

function render() {
  return renderToStaticMarkup(createElement(HomeConsent));
}

beforeEach(() => {
  state.decided = false;
  state.observer = undefined;
  state.put.mockReset();
});

afterEach(() => { onlineManager.setOnline(true); });

it("asks with a banner and keeps every choice unchecked", () => {
  const html = render();
  expect(html).toContain("data-consent-banner");
  expect(html).not.toMatch(/<dialog[^>]* open/);
  expect(html.match(/type="checkbox"/g)).toHaveLength(3);
  expect(html).not.toContain("checked");
  // 아무것도 고르지 않으면 저장할 수 없다.
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>선택 저장/);
});

it("states what each consent covers before it is given", () => {
  const html = render();
  for (const text of ["서비스 개선", "로그인 방식", "12개월", "PostHog, Inc. (privacy@posthog.com)", "미국", "이용할 때마다 암호화해 전송", "거부해도 모든 기능을 쓸 수 있어요", "환경설정에서 철회"]) expect(html).toContain(text);
});

it("saves a refusal and skips later visits", async () => {
  state.put.mockResolvedValue({ data: { decided: true, collection: false, transfer: false } });
  render();
  state.save(declined);
  await state.pending;
  expect(state.put).toHaveBeenCalledExactlyOnceWith("/users/me/analytics?initial=true&notice=v2", declined);
  expect(render()).toBe("");
});

it("reports failed saves in place of the banner and prompts on a fresh visit", async () => {
  onlineManager.setOnline(false);
  state.put.mockRejectedValue(new Error("offline"));
  render();
  state.save(declined);
  await state.pending;
  const html = render();
  expect(html).not.toContain("data-consent-banner");
  expect(html).toContain('role="status"');
  expect(html).toContain("분석 설정을 저장하지 못했습니다");
  state.observer = undefined;
  expect(render()).toContain("data-consent-banner");
});

it("retries exactly the submitted choices after a failed save", async () => {
  const choice = { collection: true, transfer: false };
  state.put.mockRejectedValueOnce(new Error("unavailable"))
    .mockResolvedValueOnce({ data: { ...choice, decided: true } });
  render();
  await expect(state.observer!.mutate(choice)).rejects.toThrow("unavailable");
  expect(render()).toContain("다시 시도");
  state.retry();
  await state.pending;
  expect(state.put).toHaveBeenCalledTimes(2);
  expect(state.put).toHaveBeenLastCalledWith("/users/me/analytics?initial=true&notice=v2", choice);
  expect(render()).toBe("");
});

it("locks the banner while a choice is being saved", async () => {
  state.put.mockResolvedValue({ data: { decided: true, collection: false, transfer: false } });
  render();
  state.save(declined);
  expect(render().match(/<button[^>]*disabled=""/g)).toHaveLength(5);
  await state.pending;
});

it("dismissing the failure toast leaves the choice undecided for the next visit", async () => {
  state.put.mockRejectedValueOnce(new Error("offline"));
  render();
  state.save(declined);
  await state.pending;
  expect(render()).toContain("알림 닫기");
  state.dismiss();
  expect(state.put).toHaveBeenCalledTimes(1);
  expect(state.decided).toBe(false);
  state.observer = undefined;
  expect(render()).toContain("data-consent-banner");
});
