import type { MetadataRoute } from "next";
import { guides, guideHref } from "@/features/guide/guides";
import { isPublicSite, languageLinks, siteOrigin } from "./public-site";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!isPublicSite()) return [];
  const base = siteOrigin();
  const languages = { ko: base + "/landing/ko", en: base + "/landing/en", "x-default": base + "/landing/en" };
  const lastModified = "2026-12-30";
  return [
    ...[languages.ko, languages.en].map(url => ({ url, lastModified, alternates: { languages } })),
    ...guides.flatMap(guide => {
      const links = languageLinks(guideHref(guide));
      return [links.ko, links.en].map(url => ({ url, lastModified, alternates: { languages: links } }));
    }),
  ];
}
