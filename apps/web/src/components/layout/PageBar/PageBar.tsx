"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import styles from "./PageBar.module.scss";

export type Crumb = { label: string; href?: string };

// 본문 맨 위의 현재 위치 표시줄(시안 div.bc). 마지막 항목이 현재 화면이다.
export function PageBar({ items }: { items: Crumb[] }) {
  const { t: msg } = useLocale();
  return (
    <header className={styles.bar}>
      <nav aria-label={msg("현재 위치")}>
        <ol className={styles.trail}>
          {items.map((item, index) => {
            const current = index === items.length - 1;
            return (
              <li key={item.label} className={styles.item} aria-current={current ? "page" : undefined}>
                {index > 0 && <span className={styles.separator} aria-hidden="true">/</span>}
                {item.href && !current ? <Link href={item.href} className={styles.link}>{item.label}</Link> : <span className={current ? styles.current : styles.link}>{item.label}</span>}
              </li>
            );
          })}
        </ol>
      </nav>
    </header>
  );
}
