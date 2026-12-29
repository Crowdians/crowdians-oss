"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { TextLink } from "../TextLink/TextLink";
import styles from "./TermsNotice.module.scss";

export function TermsNotice() {
  const { t: msg } = useLocale();
  return (
    <p className={styles.root}>
      {msg("계속 진행하면 서비스의")} <TextLink href="/terms" tone="muted" className={styles.underline}>{msg("이용약관")}</TextLink>  {msg("및")}{" "}
      <TextLink href="/privacy" tone="muted" className={styles.underline}>{msg("개인정보처리방침")}</TextLink>{msg("에 동의하는 것으로 간주됩니다")}
    </p>
  );
}
