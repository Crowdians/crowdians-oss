import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import Page, { generateMetadata } from "@/app/docs/[[...path]]/page";
import { GuideNav } from "./GuideNav";
import { guideHref, guides } from "./guides";

const state = vi.hoisted(() => ({ locale: "ko" as "ko" | "en" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("server-only", () => ({}));
vi.mock("./PublicHeader", () => ({ PublicHeader: () => null }));
vi.mock("./SetupCopy", () => ({ SetupCopy: () => null }));
vi.mock("@/i18n/server", () => ({ requestLocale: () => state.locale }));
vi.mock("@/i18n/LocaleProvider", () => ({
  useLocale: () => ({ locale: state.locale, t: translator(state.locale) }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(url); },
}));

it.each(["ko", "en"] as const)("redirects the %s index to its canonical first feature", async locale => {
  state.locale = locale;
  const props = { params: Promise.resolve({ path: ["features"] }) };
  const target = `/${locale}/docs/features/repositories`;
  await expect(Page(props)).rejects.toThrow(target);
  expect((await generateMetadata(props)).alternates?.canonical).toMatch(new RegExp(target + "$"));
});

it.each(["ko", "en"] as const)("marks only the current %s guide in both menus", locale => {
  state.locale = locale;
  const pages = guides.map(g => ({
    href: "/" + locale + guideHref(g), title: g.title[locale], group: g.group?.[locale],
  }));
  for (const active of pages) {
    const html = renderToStaticMarkup(createElement(GuideNav, { pages, active }));
    expect(html.match(/<details\b/g)).toHaveLength(3);
    expect(html.match(/<details[^>]* open=""/g) ?? []).toHaveLength(active.group ? 2 : 0);
    const current = html.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(2);
    for (const link of current) expect(link).toContain(`href="${active.href}"`);
    if (active.group) expect(html).toContain(active.group + " · " + active.title);
  }
});

it.each(["ko", "en"] as const)("renders both paths, an inline table of contents and branded app links (%s)", async locale => {
  state.locale = locale;
  const render = async (path: string[]) => renderToStaticMarkup(await Page({ params: Promise.resolve({ path }) }));
  const start = await render([]);
  expect(start).toContain(locale === "ko" ? "웹에서 바로 시작하기" : "Start on the web");
  expect(start).toContain(locale === "ko" ? "AI·프로젝트와 연결하기" : "Connect AI or a project");
  expect(start).toContain(locale === "ko" ? "이 페이지 목차" : "On this page");
  expect(start).toContain('href="#web"');
  const apps = await render(["mcp"]);
  for (const id of ["pickle", "muse", "claude", "codex", "antigravity", "grok", "desktop"]) {
    expect(apps).toContain(`href="#${id}"`);
  }
  expect(apps).toContain("cursor.svg");
  expect(apps).toContain(locale === "ko" ? "채팅 프롬프트" : "Chat prompt");
});
