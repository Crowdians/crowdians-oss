"use client";

import { SkeletonBox } from "skullet/react";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./Skeleton.module.scss";

export function Skeleton({ label, rows = 4 }: { label?: string; rows?: number }) {
  const { t } = useLocale();
  return (
    <div role="status" aria-busy="true" aria-label={label ?? t("불러오는 중…")} className={styles.root}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className={styles.row}>
          <SkeletonBox width={36} height={36} radius={9} />
          <div>
            <SkeletonBox width={i % 2 ? "54%" : "76%"} height={13} radius={5} />
            <SkeletonBox width="36%" height={10} radius={5} />
          </div>
        </div>
      ))}
    </div>
  );
}
