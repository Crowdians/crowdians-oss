"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./RetryAction.module.scss";

export function RetryAction({ onClick, busy = false }: { onClick: () => void; busy?: boolean }) {
  const { t } = useLocale();
  return (
    <button type="button" className={styles.retry} onClick={onClick} disabled={busy} aria-busy={busy}>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 11a9 9 0 1 1 2.4 7M3 4v7h7" />
      </svg>
      {t("다시 시도")}
    </button>
  );
}
