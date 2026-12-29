"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { LinkLimitNotice } from "@/features/links/components/LinkLimit/LinkLimit";
import { documentLinkLimit } from "@/features/links/model/limit";
import { DOCUMENT_TYPE_LABEL, DocTypeIcon } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { messages } from "@/constants/messages";
import type { CandidateLink } from "../../model/types";
import styles from "./LinkList.module.scss";

function LinkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="var(--color-muted)" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 5H5.5a3 3 0 0 0 0 6H7M9 5h1.5a3 3 0 0 1 0 6H9M5.5 8h5" />
    </svg>
  );
}

type Props = { links: CandidateLink[]; onRemove: (index: number) => void; onEditRevision: (index: number) => void; onAdd: () => void };

export function LinkList({ links, onRemove, onEditRevision, onAdd }: Props) {
  const { t: msg } = useLocale();
  return (
    <section className={styles.root} aria-label={msg("참고한 문서 링크")}>
      <h3 className={styles.title}>{msg("참고한 문서 링크")}</h3>
      {links.length >= documentLinkLimit && <LinkLimitNotice />}
      <ul className={styles.list}>
        {links.map((link, index) => {
          const title = link.title ?? msg(messages.inbox.unknownDocument);
          const typeName = link.type && msg(DOCUMENT_TYPE_LABEL[link.type]);
          const revision = link.revisionNumber ? msg("수정본 {0}", link.revisionNumber) : msg("수정본 미확인");
          return (
            <li key={`${link.targetDocumentId}-${index}`} className={styles.row}>
              {link.type && typeName
                ? <span className={styles.icon} role="img" aria-label={typeName}>
                    <DocTypeIcon type={link.type} />
                    <span aria-hidden="true" className={styles.tooltip}>{typeName}</span>
                  </span>
                : <span className={styles.icon}><LinkIcon /></span>}
              <span className={styles.name}>{title}</span>
              {link.kind === "registered" ? (
                <button type="button" className={styles.revision} aria-haspopup="dialog" aria-label={msg("{0} 링크의 참고한 수정본 바꾸기, 현재 {1}", title, revision)}
                  onClick={() => onEditRevision(index)}>
                  {revision}
                  <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <span aria-hidden="true" className={styles.tooltip}>{msg("참고한 수정본 바꾸기")}</span>
                </button>
              ) : (
                <span className={styles.meta}>{link.kind === "missing" ? msg("찾을 수 없음 · {0}", link.shortId) : msg("같은 제출의 후보")}</span>
              )}
              <button type="button" className={styles.remove} aria-label={msg("{0} 링크 삭제", title)} title={msg("{0} 링크 삭제", title)} onClick={() => onRemove(index)}>×</button>
            </li>
          );
        })}
      </ul>
      {links.length < documentLinkLimit && <button type="button" className={styles.add} onClick={onAdd}>{msg("+ 링크 추가")}</button>}
    </section>
  );
}
