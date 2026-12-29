import { SiteDocument } from "./SiteDocument";
import { requestLocale } from "@/i18n/server";
import { AnalyticsConsent } from "@/features/analytics/AnalyticsConsent";
import type { ReactNode } from "react";
import { Providers } from "./providers";

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <SiteDocument locale={await requestLocale()} fonts="">
      <Providers>
        <div data-page-content="">{children}</div>
        <AnalyticsConsent />
      </Providers>
    </SiteDocument>
  );
}
