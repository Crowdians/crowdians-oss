"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./TypeCheckBadge.module.scss";

// 추천이 확실하지 않아 등록하기 전에 유형을 확인해야 하는 후보에 붙인다.
export function TypeCheckBadge() {
  const { t } = useLocale();
  return <span className={styles.badge}>{t("유형 확인")}</span>;
}
