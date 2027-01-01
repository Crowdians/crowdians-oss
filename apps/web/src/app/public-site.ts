import type { Metadata } from "next";

export function siteOrigin() {
  return new URL(process.env.AUTH_URL || "http://localhost:3000").origin;
}

// A production build also runs on staging. Enable discovery only on the public site.
export function isPublicSite() {
  return process.env.SEO_INDEXABLE === "true" && /^https:\/\/(www\.)?crowdians\.com$/.test(siteOrigin());
}

export function languageLinks(path: string) {
  const base = siteOrigin();
  return { ko: base + "/ko" + path, en: base + "/en" + path, "x-default": base + "/en" + path };
}

export function publicMetadata(path: string, title: string, description: string, locale: "ko" | "en"): Metadata {
  const images = ["/landing/og-" + locale + ".png"];
  return {
    metadataBase: new URL(siteOrigin()),
    title, description,
    alternates: { canonical: languageLinks(path)[locale], languages: languageLinks(path) },
    openGraph: { title, description, url: languageLinks(path)[locale], type: "website", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
