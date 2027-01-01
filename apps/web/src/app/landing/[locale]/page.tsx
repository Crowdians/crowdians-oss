import { siteOrigin, isPublicSite } from "@/app/public-site";
import type { Metadata } from "next";
import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import { Landing, description as summary } from "@/features/landing/Landing";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const title = locale === "ko"
    ? "AI는 여러 개, 기억은 한곳에 — AI 결정 기록 CLI·MCP | Crowdians"
    : "Many AIs, One Memory — AI Decision Log for CLI & MCP | Crowdians";
  const description = locale === "ko"
    ? "Claude Code, Codex, Antigravity의 결정과 이유를 CLI로, 대화 앱에서는 원격 MCP로 기록하세요. 검토함에서 문서로 등록해 다음 작업에서 다시 찾아보세요."
    : "Capture decisions from Claude Code, Codex and Antigravity via CLI, or chat apps via remote MCP. Review drafts, save documents and recall them across AIs.";
  const image = { url: `/landing/og-${locale}.png`, width: 1200, height: 630, alt: title };
  return {
    metadataBase: new URL(siteOrigin()),
    verification: isPublicSite() ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
    title,
    description,
    alternates: {
      canonical: `/landing/${locale}`,
      languages: {
        ko: "/landing/ko",
        en: "/landing/en",
        "x-default": "/landing/en",
      },
    },
    openGraph: { title, description, url: `/landing/${locale}`, type: "website", locale: locale === "ko" ? "ko_KR" : "en_US", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  const url = siteOrigin();
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", name: "Crowdians", url, logo: `${url}/apple-icon.png` },
      { "@type": "WebSite", name: "Crowdians", url, inLanguage: ["ko", "en"] },
      { "@type": "SoftwareApplication", name: "Crowdians", applicationCategory: "DeveloperApplication",
        offers: { "@type": "Offer", price: "0", priceCurrency: locale === "ko" ? "KRW" : "USD" },
        operatingSystem: "Web", url, description: summary.map(line => translator(locale)(line)).join(" ") },
    ],
  };
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
    <Landing locale={locale} />
  </>;
}
