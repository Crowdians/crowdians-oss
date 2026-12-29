"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import Link from "next/link";
import styles from "./SectionHeader.module.scss";

// 섹션 제목 + "전체 보기 ›" 링크(시안 프레임 7). href를 주지 않으면 링크를 숨긴다.
export function SectionHeader({ title, href, more }: { title: string; href?: string; more?: string }) {
  const { t: msg } = useLocale();
  return (
    <header className={styles.root}>
      <h2 className={styles.title}>{title}</h2>
      {href && <Link href={href} className={styles.more}>{more ?? msg("전체 보기")}<Image src="/assets/icons/chevron-right.svg" alt="" width={16} height={16} /></Link>}
    </header>
  );
}
