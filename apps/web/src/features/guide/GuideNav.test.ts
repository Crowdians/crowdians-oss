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

it.each(["ko", "en"] as const)("shows only the initial tab and its contents (%s)", async locale => {
  state.locale = locale;
  const render = async (path: string[]) => renderToStaticMarkup(await Page({ params: Promise.resolve({ path }) }));
  const start = await render([]);
  expect(start).toMatch(/<button[^>]*id="tab-web"[^>]*aria-selected="true"/);
  expect(start).toMatch(/<div hidden=""[^>]*id="view-first"/);
  expect(start).not.toMatch(/<div hidden=""[^>]*id="view-web"/);
  for (const id of ["web", "account", "repository", "document"]) expect(start.match(new RegExp(`href="#${id}"`, "g"))).toHaveLength(2);
  expect(start).not.toContain('href="#setup"');
  expect(start).toContain('href="/repositories?create=document"');
  const apps = await render(["mcp"]);
  expect(apps.match(/role="tab"/g)).toHaveLength(7);
  expect(apps).toMatch(/<button[^>]*id="tab-claude"[^>]*aria-selected="true"/);
  expect(apps).toContain('href="#claude"');
  expect(apps).not.toContain('href="#codex"');
  expect(apps).toContain("cursor.svg");
  expect(apps).toContain(locale === "ko" ? "공식 디렉터리" : "Official directory");
  const cli = await render(["cli"]);
  for (const id of ["login", "hooks", "existing-project", "drafts", "submit", "search"])
    expect(cli).toMatch(new RegExp(`<details[^>]*id="${id}"`));
  expect(cli).toContain('<a href="#submit">');
  for (const html of [start, apps, cli]) {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
  }
});

it.each(["ko", "en"] as const)("publishes localized metadata and structured data for every %s guide", async locale => {
  state.locale = locale;
  for (const guide of guides) {
    const props = { params: Promise.resolve({ path: guide.slug ? guide.slug.split("/") : [] }) };
    const metadata = await generateMetadata(props);
    const base = new URL(metadata.metadataBase!).origin;
    const url = base + "/" + locale + guideHref(guide);
    expect(metadata.title).toBe(guide.seoTitle![locale] + " | Crowdians");
    expect(metadata.description).toBe(guide.seoDescription![locale]);
    expect(metadata.alternates?.languages?.["x-default"]).toBe(base + "/en" + guideHref(guide));
    const html = renderToStaticMarkup(await Page(props));
    expect(html).toContain(">" + guide.title[locale] + "</h1>");
    const json = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)![1]!;
    const [breadcrumbs, article] = JSON.parse(json)["@graph"];
    const items = [base + "/landing/" + locale, base + "/" + locale + "/docs"];
    if (guide.slug) items.push(url);
    expect(breadcrumbs).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, item })),
    });
    expect(article).toMatchObject({
      "@type": "TechArticle", headline: guide.title[locale], description: metadata.description,
      inLanguage: locale, url, publisher: { "@type": "Organization", name: "Crowdians" },
    });
  }
});
