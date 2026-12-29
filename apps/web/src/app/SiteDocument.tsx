import { LocaleProvider } from "@/i18n/LocaleProvider";
import type { Locale } from "@/i18n/locale";
import type { ReactNode } from "react";
import { ThemeInitScript } from "@/features/theme/ThemeInitScript";
import "@/styles/globals.scss";

type Props = { locale: Locale; fonts: string; children: ReactNode; landing?: boolean };

export function SiteDocument({ locale, fonts, children, landing }: Props) {
  return (
    <html lang={locale} data-landing={landing || undefined} className={fonts} suppressHydrationWarning>
      <head>
        <ThemeInitScript />
      </head>
      <body>
        <LocaleProvider initial={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
