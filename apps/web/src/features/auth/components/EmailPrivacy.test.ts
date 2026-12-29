import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import { ForgotPasswordForm } from "./ForgotPasswordForm/ForgotPasswordForm";
import { ResetPasswordForm } from "./ResetPasswordForm/ResetPasswordForm";
import { VerifyEmailForm } from "./VerifyEmailForm/VerifyEmailForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko") }) }));

it("가입과 복구 화면에서 메일 도착을 단정하지 않고 연결 종료를 안내한다", () => {
  const future = Date.now() + 60_000;
  const data = { email: "sample@example.org", expiresAt: future, resendAt: future };
  const html = renderToStaticMarkup(
    createElement(QueryClientProvider, { client: new QueryClient() },
      createElement(ForgotPasswordForm, {}),
      createElement(VerifyEmailForm, { ...data, purpose: "signup" }),
      createElement(VerifyEmailForm, { ...data, purpose: "password-reset" }),
      createElement(ResetPasswordForm, {}),
    ),
  );
  expect(html).toContain("가입할 수 있는 주소라면 sample@example.org");
  expect(html).toContain("가입한 주소라면 sample@example.org");
  expect(html).toContain("모든 기기에서 로그아웃되고 CLI·MCP 연결이 해제");
  expect(html).not.toMatch(/이미 가입된 이메일|가입되지 않은 이메일|보냈습니다/);
});
