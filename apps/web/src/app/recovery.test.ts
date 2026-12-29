import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { requestLocale } from "@/i18n/server";
import PageError from "./error";
import GlobalError from "./global-error";
import NotFound from "./not-found";

vi.mock("@/i18n/server", () => ({ requestLocale: vi.fn() }));

it.each([PageError, GlobalError])("renders safe recovery without providers", (Boundary) => {
  const error = Object.assign(new Error("private-message"), { digest: "private-digest" });
  const html = renderToStaticMarkup(createElement(Boundary, { error, reset: vi.fn() }));
  expect(html).toContain('lang="ko"');
  expect(html).toContain("다시 시도");
  expect(html).toContain("이전 페이지로");
  expect(html).toContain('href="/"');
  expect(html).toContain("mailto:support@crowdians.com");
  expect(html).not.toContain("private-");
});

it.each(["ko", "en"] as const)("renders %s 404 page with quick destinations", async (locale) => {
  vi.mocked(requestLocale).mockResolvedValue(locale);
  const html = renderToStaticMarkup(await NotFound());
  expect(html).toContain("404");
  expect(html).toContain(locale === "ko" ? "이 경로에 남겨둔 기억이 없어요" : "No memory saved at this address");
  expect(html).toContain('href="/"');
  expect(html).toContain('href="/home"');
  expect(html).toContain('href="/search"');
  expect(html).toContain(`href="/${locale}/docs"`);
  expect(html).toContain('href="/review"');
});
