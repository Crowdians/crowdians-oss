import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/i18n/locale";
import { translator } from "@/i18n/messages";
import s from "./PublicFooter.module.scss";

export function PublicFooter({ locale }: { locale: Locale }) {
  const t = translator(locale);
  return <footer className={s.root}>
    <span className={s.brand}><Image unoptimized src="/landing/brand.webp" alt="" width={32} height={32} />Crowdians</span>
    <Link href="/terms">{t("이용약관")}</Link>
    <Link href="/privacy">{t("개인정보처리방침")}</Link>
    <a href="mailto:support@crowdians.com">support@crowdians.com</a>
  </footer>;
}
