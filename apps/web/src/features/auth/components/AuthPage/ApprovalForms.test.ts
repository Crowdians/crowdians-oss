import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { CLI_AUTHORIZE, MCP_AUTHORIZE, MCP_DEVICE } from "@/lib/session-path";
import { LoginForm } from "../LoginForm/LoginForm";
import { SignUpForm } from "../SignUpForm/SignUpForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (text: string) => text }) }));

function render(form: ReactElement) {
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, form));
}

it.each([CLI_AUTHORIZE, MCP_DEVICE, MCP_AUTHORIZE + "?request_id=3cd3df50-5d80-4868-b51c-fb63035ba35b"])(
  "%s로 돌아가는 로그인과 회원가입은 시간 안내 없이 승인 경로를 유지한다", next => {
    const login = render(createElement(LoginForm, { next, emailEnabled: true }));
    const signup = render(createElement(SignUpForm, { nextPath: next }));
    const query = "?next=" + encodeURIComponent(next);
    for (const html of [login, signup]) {
      expect(html).not.toMatch(/10분|연결을 위해|data-connection|만료됐어요/);
      expect(html).toContain("/api/auth/login/google" + query);
    }
    expect(login).toContain("/signup" + query);
    expect(login).toContain("/forgot-password" + query);
    expect(signup).toContain("/login" + query);
  },
);
