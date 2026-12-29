"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import type { DocumentType } from "@/features/home/model/types";
import styles from "./DocTypeBadge.module.scss";

export const DOCUMENT_TYPE_LABEL: Record<DocumentType, string> = {
  problem: "문제",
  question: "질문",
  evidence: "근거",
  proposal: "제안",
  decision: "결정",
  result: "결과",
};

export function DocTypeIcon({ type }: { type: DocumentType }) {
  return <Image src={`/assets/icons/type-${type}.svg`} alt="" width={16} height={16} />;
}

export function DocTypeBadge({ type }: { type: DocumentType }) {
  const { t: msg } = useLocale();
  return (
    <span className={styles.badge}>
      <DocTypeIcon type={type} />
      {msg(DOCUMENT_TYPE_LABEL[type] ?? type)}
    </span>
  );
}
