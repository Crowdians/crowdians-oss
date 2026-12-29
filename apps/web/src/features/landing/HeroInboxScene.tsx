"use client";

import { Author } from "@/components/ui/Author/Author";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { useLocale } from "@/i18n/LocaleProvider";
import s from "./HeroInboxScene.module.scss";

export function HeroInboxScene({ title, decision }: { title: string; decision: string }) {
  const { t } = useLocale();
  return <div className={s.scene}>
    <div className={s.review}>
      <div className={s.heading}>{t("검토함")}</div>
      <div className={s.card}>
        <div className={s.byline}><Author agent="claude-code" /> · {t("방금 전")}</div>
        <b className={s.title}>{title}</b>
        <div>{decision}</div>
        <div className={s.suggest}>
          {t("추천 유형")}
          <span className={s.selected}><DocTypeBadge type="decision" /> ✓</span>
        </div>
        <div className={s.register}>
          {t("이 후보만 등록")}
          <span className={s.pointer}>
            <svg width="34" height="40" viewBox="0 0 34 40">
              <path d="M4 3L30 23L18 24L11 35Z" fill="var(--color-ink)" stroke="var(--color-on-ink)" strokeWidth="2.4" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
    </div>
    <div className={s.toast}>✓ {t("후보 {0}개를 등록했어요", 1)}</div>
  </div>;
}
