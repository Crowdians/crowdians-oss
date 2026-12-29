import { siteOrigin, isPublicSite } from "@/app/public-site";
import type { Metadata } from "next";
import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import { Landing, description as summary } from "@/features/landing/Landing";

type Props = { params: Promise<{ locale: Locale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = translator(locale);
  const title = t("AI는 여러 개, 기억은 한곳에.") + " | Crowdians";
  const description = summary.map(line => t(line)).join(" ");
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
        "x-default": "/",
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
      { "@type": "Organization", name: "Crowdians", url },
      { "@type": "WebSite", name: "Crowdians", url, inLanguage: ["ko", "en"] },
      { "@type": "SoftwareApplication", name: "Crowdians", applicationCategory: "DeveloperApplication",
        operatingSystem: "Web", url, description: summary.map(line => translator(locale)(line)).join(" ") },
    ],
  };
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
    <Landing locale={locale} />
  </>;
}
