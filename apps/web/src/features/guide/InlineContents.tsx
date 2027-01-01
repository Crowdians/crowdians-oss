"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import type { ContentsItem } from "./GuideNav";
import { useInView } from "./GuideView";
import s from "./InlineContents.module.scss";

/** 좁은 화면에서 본문 위에 접어 두는 목차 */
export function InlineContents({ sections }: { sections: ContentsItem[] }) {
  const { t } = useLocale();
  const inView = useInView();
  return <details className={s.root}>
    <summary>{t("이 페이지 목차")} <span aria-hidden="true">▾</span></summary>
    <nav aria-label={t("이 페이지 목차")}>{sections.filter(inView).map(({ href, title }) =>
      <a href={href} key={href}>{title}</a>)}</nav>
  </details>;
}
