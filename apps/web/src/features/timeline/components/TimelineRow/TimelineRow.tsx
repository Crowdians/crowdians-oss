"use client";

import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";

import { useState } from "react";
import { DocTypeBadge, DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { formatTimelineDate } from "@/lib/format/relative-time";
import type { BatchInfo, TimelineItem } from "../../model/types";
import styles from "./TimelineRow.module.scss";

export const EVENT_LABEL = { registered: "문서 생성", edited: "수정", linked: "링크 추가", batch: "일괄 등록" } as const;
const svg = { width: 18, height: 18, viewBox: "0 0 18 18", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const PencilIcon = () => <svg {...svg}><path d="M3 15l.8-3.2L12.3 3.3a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2l-8.5 8.5L3 15z" /></svg>;
const LinkIcon = () => <svg {...svg}><path d="M7.5 10.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M10.5 7.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8" /></svg>;
const CheckIcon = () => <svg {...svg}><path d="M2.5 9.5l3 3 5-6M8.5 12.5l1 1 5.5-7" /></svg>;

type Props = { item: TimelineItem; onUndo: (batch: BatchInfo) => void; undoing: boolean };

export function TimelineEventIcon({ event }: { event: TimelineItem["event"] }) {
  if (event === "registered") return <svg {...svg}><path d="M4 2h6l4 4v10H4zM10 2v4h4M7 11h4m-2-2v4" /></svg>;
  return event === "edited" ? <PencilIcon /> : event === "linked" ? <LinkIcon /> : <CheckIcon />;
}

// 이벤트 한 줄. 이벤트 종류별로 제목과 보조 정보가 다르다.
export function TimelineRow({ item, onUndo, undoing }: Props) {
  const { t: msg, locale: lang } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const href = `/documents/${item.documentId}?revision=${item.revisionId}`;
  const batch = item.event === "batch" ? item.batch : null;
  const target = item.event === "linked" ? item.addedLinks[0] : null;
  const hash = batch ? null : item.shortRevisionId;
  return (
    <li className={styles.row}>
      <span className={styles.icon}><TimelineEventIcon event={item.event} /></span>
      <div className={styles.body}>
        <p className={styles.title}>
          <span className={styles.kind}>{msg(EVENT_LABEL[item.event])}</span>
          {batch ? (
            <button type="button" className={styles.toggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
              {msg("추천대로 후보 {0}개 등록", batch.candidateCount)}
            </button>
          ) : <Link href={href} className={styles.link}>{item.title}</Link>}
          {target && (
            <>
              <span className={styles.arrow} aria-label={msg("링크 대상")}>→</span>
              <Link href={`/documents/${target.documentId}`} className={styles.link}>{target.title}</Link>
              {item.addedLinks.length > 1 && <span className={styles.more}>{msg("외")} {item.addedLinks.length - 1}{msg("개")}</span>}
            </>
          )}
        </p>
        <p className={styles.meta}>
          {!batch && <><Author {...item} />
            <span aria-hidden="true">·</span></>}
          {batch ? (
            <span>{msg(lang === "en" && batch.newDocuments === 1 ? "문서 1" : "문서 {0}", batch.newDocuments)} · {msg(lang === "en" && batch.revisions === 1 ? "수정 1" : "수정 {0}", batch.revisions)}</span>
          ) : (
            <span className={styles.chip}>{msg(DOCUMENT_TYPE_LABEL[item.type])}</span>
          )}
          {item.event === "edited" && <span>r{Math.max(1, item.revisionNumber - 1)} → r{item.revisionNumber}</span>}
        </p>
        {hash && <span className={styles.hash}>{hash}</span>}
      </div>
      {batch && <button type="button" className={styles.undo} disabled={undoing} onClick={() => onUndo(batch)}>
        <svg {...svg} width="14" height="14"><path d="m7 3-4 4 4 4M3 7h8a4 4 0 1 1 0 8H8" /></svg>
        {msg("되돌리기")}
      </button>}
      <time className={styles.time} dateTime={item.occurredAt}>{formatTimelineDate(item.occurredAt, undefined, lang)}</time>
      {batch && expanded && <ul className={styles.documents}>
        {batch.documents.map(doc => <li key={doc.documentId}>
          <DocTypeBadge type={doc.type} />
          <Link className={styles.link} href={`/documents/${doc.documentId}?revision=${doc.revisionId}`}>{doc.title}</Link>
          <span>{msg(doc.isNew ? "신규" : "수정")}</span>
        </li>)}
        {batch.documents.length < batch.candidateCount && <li>{msg("이 저장소에서 볼 수 있는 문서만 표시해요.")}</li>}
      </ul>}
    </li>
  );
}
