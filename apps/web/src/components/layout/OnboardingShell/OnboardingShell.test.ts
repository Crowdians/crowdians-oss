import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { ONBOARDING_TRANSITION_KEY } from "@/features/onboarding/model/steps";
import { OnboardingShell } from "./OnboardingShell";

const mocks = vi.hoisted(() => ({
  isMutating: vi.fn(),
  cancelPending: vi.fn(),
  useSignOut: vi.fn(),
  mutate: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useIsMutating: mocks.isMutating }));
vi.mock("@/features/onboarding/api", () => ({ onboardingApi: { cancelPending: mocks.cancelPending } }));
vi.mock("@/features/settings/use-sign-out", () => ({ useSignOut: mocks.useSignOut }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

function findButton(node: ReactNode): ReactElement<{ disabled?: boolean; onClick?: () => void }> | undefined {
  if (!isValidElement(node)) return undefined;
  if (node.type === "button") return node as ReactElement<{ disabled?: boolean; onClick?: () => void }>;
  const children = (node.props as { children?: ReactNode }).children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = findButton(child);
    if (found) return found;
  }
  return undefined;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.isMutating.mockReturnValue(0);
  mocks.useSignOut.mockReturnValue({ mutate: mocks.mutate, isPending: false, isSuccess: false, isError: false });
});

it("가입 대기 상태에서는 로고 클릭 시 대기 취소 후 랜딩으로 이동하도록 설정한다", async () => {
  const tree = OnboardingShell({ step: 1, pendingSignup: true, illustration: null, children: null });
  const options = mocks.useSignOut.mock.calls[0]?.[0] as { redirectTo?: string; beforeLogout?: () => Promise<void> };
  expect(options.redirectTo).toBe("/");
  expect(options.beforeLogout).toBeTypeOf("function");

  await options.beforeLogout?.();
  expect(mocks.cancelPending).toHaveBeenCalledOnce();

  const button = findButton(tree);
  expect(button?.props.disabled).toBe(false);
  button?.props.onClick?.();
  expect(mocks.mutate).toHaveBeenCalledWith("logout");
});

it("가입 대기 상태가 아니면 대기 취소를 연결하지 않는다", () => {
  OnboardingShell({ step: 2, illustration: null, children: null });
  const options = mocks.useSignOut.mock.calls[0]?.[0] as { redirectTo?: string; beforeLogout?: () => Promise<void> };
  expect(options.redirectTo).toBe("/");
  expect(options.beforeLogout).toBeUndefined();
});

it("온보딩 전환 요청이 진행 중이면 로고 버튼을 비활성화하고 클릭을 차단한다", () => {
  mocks.isMutating.mockReturnValue(1);
  const tree = OnboardingShell({ step: 1, pendingSignup: true, illustration: null, children: null });
  expect(mocks.isMutating).toHaveBeenCalledWith({ mutationKey: ONBOARDING_TRANSITION_KEY });

  const button = findButton(tree);
  expect(button?.props.disabled).toBe(true);
  button?.props.onClick?.();
  expect(mocks.mutate).not.toHaveBeenCalled();
});

it.each([
  [true, "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요"],
  [false, "로그아웃하지 못했어요. 다시 시도해 주세요."],
])("이탈 실패 시 상태에 맞는 오류 문구를 표시한다 (pendingSignup=%s)", (pendingSignup, expected) => {
  mocks.useSignOut.mockReturnValue({ mutate: mocks.mutate, isPending: false, isSuccess: false, isError: true });
  const html = renderToStaticMarkup(createElement(OnboardingShell, { step: 1, pendingSignup, illustration: null, children: null }));
  expect(html).toContain('role="alert"');
  expect(html).toContain(expected);
});
