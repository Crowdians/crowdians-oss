"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useState } from "react";
import styles from "./CopyChip.module.scss";

// 명령 한 줄과 복사 버튼(시안 "불러오기").
export function CopyChip({ text, label }: { text: string; label: string }) {
  const { t: msg } = useLocale();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* 권한이 없으면 직접 선택해 복사한다 */ }
  }
  return (
    <span className={styles.chip}>
      <code className={styles.code}>{text}</code>
      <button type="button" className={styles.copy} aria-label={label} title={label} onClick={copy}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" /></svg>
      </button>
      <span role="status" className={styles.status}>{copied ? msg("복사했습니다") : ""}</span>
    </span>
  );
}
