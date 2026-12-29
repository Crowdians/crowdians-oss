import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppError } from "@/lib/http/app-error";
import { SessionProvider } from "./SessionProvider";

const { query, redirect } = vi.hoisted(() => ({
  query: vi.fn(),
  redirect: vi.fn((url: string) => { throw new Error(url); }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: query }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (text: string) => text }) }));

function renderCliSession() {
  return renderToStaticMarkup(createElement(SessionProvider, {
    cli: true, fallback: "loading", children: "approval",
  }));
}

it("CLI 세션이 없으면 별도 클릭 없이 로그인으로 보내고 승인 경로로 복귀한다", () => {
  query.mockReturnValue({ isError: true, error: new AppError(401, "unauthorized", "") });
  expect(renderCliSession).toThrow("/login?next=%2Fcli%2Fauthorize");
});

it("세션을 확인 중이거나 일시적으로 확인할 수 없으면 로그인으로 보내지 않는다", () => {
  redirect.mockClear();
  query.mockReturnValue({ isPending: true });
  expect(renderCliSession()).toBe("loading");
  query.mockReturnValue({ isError: true, error: new AppError(503, "unavailable", "") });
  expect(renderCliSession()).toContain("다시 시도");
  query.mockReturnValue({ data: { id: "user" } });
  expect(renderCliSession()).toBe("approval");
  expect(redirect).not.toHaveBeenCalled();
});
