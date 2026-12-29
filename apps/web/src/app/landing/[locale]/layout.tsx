import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SiteDocument } from "@/app/SiteDocument";
import { AnalyticsConsent } from "@/features/analytics/AnalyticsConsent";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: "ko" }, { locale: "en" }];
}

export default async function LandingLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (locale !== "ko" && locale !== "en") notFound();
  return (
    <SiteDocument locale={locale} fonts="" landing>
      <div data-page-content="">{children}</div>
      <AnalyticsConsent />
    </SiteDocument>
  );
}
