"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { messages } from "@/constants/messages";
import { documentLinkLimit } from "@/features/links/model/limit";
import { LinkLimitNotice } from "@/features/links/components/LinkLimit/LinkLimit";
import type { LinkedDocument } from "../../model/types";
import styles from "./LinkChips.module.scss";

type Props = { links: LinkedDocument[]; onAdd?: () => void; onRemove?: (index: number) => void };



// 링크한 문서 칩 목록(+ 추가). onRemove가 있으면 칩마다 삭제 버튼을 보여 준다(편집 중).
export function LinkChips({ links, onAdd, onRemove }: Props) {
  const { t: msg } = useLocale();
  const full = links.length >= documentLinkLimit;
  const revisionLabel = (link: LinkedDocument) => (link.kind === "missing" ? msg("찾을 수 없음") : link.revisionNumber ? msg("수정본 {0}", link.revisionNumber) : msg("미확인"));
  return (
    <>
      {full && onRemove && <LinkLimitNotice />}
      {links.map((link, index) => {
        const label = link.title ?? msg(messages.document.unknownDocument);
        const content = <><span className={styles.title}>{label}</span><span className={styles.revision}>{revisionLabel(link)}</span></>;
        return (
          <span key={`${link.targetDocumentId}-${index}`} className={styles.chip}>
            {link.kind === "registered" ? <Link href={`/documents/${link.targetDocumentId}`} className={styles.link}>{content}</Link> : <span className={styles.link}>{content}</span>}
            {onRemove && <button type="button" className={styles.remove} aria-label={msg("{0} 링크 삭제", label)} title={msg("{0} 링크 삭제", label)} onClick={() => onRemove(index)}>×</button>}
          </span>
        );
      })}
      {onAdd && !full && <button type="button" className={styles.add} onClick={onAdd}>{msg("참고 문서 추가")}</button>}
    </>
  );
}
