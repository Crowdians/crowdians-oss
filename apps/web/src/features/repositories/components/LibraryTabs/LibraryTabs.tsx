"use client";

import clsx from "clsx";
import Link from "next/link";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./LibraryTabs.module.scss";

const TABS = [
  { href: "/repositories", label: "저장소" },
  { href: "/documents", label: "전체 문서" },
] as const;

// 전체 저장소 목록과 전체 문서 목록을 오가는 탭.
export function LibraryTabs({ current, className }: { current: (typeof TABS)[number]["href"]; className?: string }) {
  const { t } = useLocale();
  return (
    <nav className={clsx(styles.tabs, className)} aria-label={t("목록 종류")}>
      {TABS.map(({ href, label }) => (
        <Link key={href} href={href} className={styles.tab} aria-current={href === current ? "page" : undefined}>{t(label)}</Link>
      ))}
    </nav>
  );
}
