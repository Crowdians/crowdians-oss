import { afterEach, expect, it, vi } from "vitest";
import config from "../../next.config";
import robots from "./robots";
import sitemap from "./sitemap";
import { guideHref, guides } from "@/features/guide/guides";

afterEach(() => vi.unstubAllEnvs());

it.each([["https://stage.example.invalid", "true"], ["https://crowdians.com", undefined]])(
  "keeps discovery disabled for %s unless explicitly public", async (origin, enabled) => {
    vi.stubEnv("AUTH_URL", origin);
    vi.stubEnv("SEO_INDEXABLE", enabled);
    expect(sitemap()).toEqual([]);
    expect(robots().rules).toMatchObject({ disallow: "/" });
    expect(await config("test").headers!()).toContainEqual(expect.objectContaining({ source: "/:path*" }));
  },
);

it("lists only public pages and excludes private routes from indexing", async () => {
  const origin = "https://crowdians.com";
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("SEO_INDEXABLE", "true");
  expect(robots().sitemap).toBe(origin + "/sitemap.xml");
  const entries = sitemap();
  expect(entries).toHaveLength(22);
  for (const entry of entries) {
    expect(entry.lastModified).toBe("2026-12-30");
    const languages = entry.alternates!.languages!;
    expect(languages["x-default"]).toBe(languages.en);
    expect(entries.map(page => page.url)).toContain(languages.en);
  }
  expect(entries.map(entry => entry.url)).toEqual(
    ["/landing/ko", "/landing/en", ...guides.flatMap(g => ["/ko" + guideHref(g), "/en" + guideHref(g)])].map(path => origin + path),
  );
  const headers = await config("test").headers!();
  expect(headers.map(rule => rule.source)).toEqual(expect.arrayContaining([
    "/terms/:path*", "/privacy/:path*", "/en/privacy/:path*", "/ko/terms/:path*",
    "/login/:path*", "/repositories/:path*", "/documents/:path*", "/mcp/:path*", "/cli/:path*",
  ]));
  expect(headers.every(rule => rule.headers.some(h => h.value.includes("noindex")))).toBe(true);
});
