"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { Author } from "@/components/ui/Author/Author";
import { Button } from "@/components/ui/Button/Button";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useRevisionOptions } from "@/features/links/hooks/use-links";
import { fromDocumentLink } from "@/features/analytics/activity";
import { useLocale } from "@/i18n/LocaleProvider";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { DocumentDetail } from "../../model/types";
import { Backlinks } from "../Backlinks/Backlinks";
import { CopyChip } from "../CopyChip/CopyChip";
import { PanelButton } from "../PanelButton/PanelButton";
import styles from "./DocumentView.module.scss";

// [name, icon path]
const tabs = [
  ["백링크", "M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2"],
  ["참고", "M5 19 19 5M6 5h13v13"],
  ["이력", "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2"],
  ["커밋", "M2 12h5m10 0h5M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0"],
  ["정보", "M12 8h.01M12 11v6M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0"],
] as const;

export function PanelIcon() {
  return <svg width="17" height="17" fill="none" stroke="currentColor" viewBox="0 0 20 20" strokeWidth="1.4" aria-hidden>
    <rect x="2" y="3" width="16" height="14" rx="2"/><path d="M13 3v14"/>
  </svg>;
}

function History({ doc, info, onDelete, deleting, dirty }: { doc: DocumentDetail; info: boolean; onDelete?: () => void; deleting?: boolean; dirty: boolean }) {
  const { t, locale } = useLocale();
  const query = useRevisionOptions(doc.documentId);
  if (query.isPending) return <Skeleton rows={3} />;
  if (query.isError) return <QueryError error={query.error} retry={() => query.refetch()} />;
  const revisions = [...query.data].sort((a,b) => b.number - a.number);
  const first = revisions.at(-1);
  const channel = doc.mcpClient ? "MCP" : doc.source?.toUpperCase();
  if (info) return <>
    <dl className={styles.details}>
      <dt>{t("유형")}</dt><dd><DocTypeBadge type={doc.type} /></dd>
      {first && first.revisionId !== doc.revisionId && <><dt>{t("최초 작성자")}</dt>
        <dd><Author agent={first.agent} source={first.source} mcpClient={first.mcpClient} /></dd></>}
      <dt>{t(first?.revisionId === doc.revisionId ? "작성자" : "수정본 작성자")}</dt><dd><Author agent={doc.agent} source={doc.source} mcpClient={doc.mcpClient} /></dd>
      {channel && <><dt>{t("제출 경로")}</dt><dd>{channel}</dd></>}
      <dt>{t("공개 범위")}</dt><dd>{t(doc.visibility === "private" ? "비공개" : "공개")}</dd>
      {first && <><dt>{t("최초 등록")}</dt><dd>{new Date(first.registeredAt).toLocaleDateString(locale)}</dd></>}
      <dt>{t("수정본")}</dt><dd>{t("수정본 {0}", doc.revisionNumber)}</dd>
      <dt>{t("마지막 수정")}</dt><dd>{formatRelativeTime(doc.registeredAt, undefined, locale)}</dd>
      <dt>{t("문서 ID")}</dt><dd>{doc.shortId}</dd>
    </dl>
    <h2>{t("CLI로 불러오기")}</h2>
    <CopyChip text={"crowdians read " + doc.documentId} label={t("문서 조회 명령 복사")} />
    {onDelete && (
      <div className={styles.dangerZone}>
        <Button variant="secondary" size="sm" className={styles.deleteButton} disabled={deleting || dirty} onClick={onDelete}>
          {t("문서 삭제")}
        </Button>
        {dirty && <p>{t("삭제하려면 먼저 변경 내용을 저장하거나 취소해 주세요.")}</p>}
      </div>
    )}
  </>;
  return revisions.map((r,i) => <Link className={styles.revision} key={r.revisionId}
    aria-current={r.revisionId === doc.revisionId ? "page" : undefined}
    href={"/documents/" + doc.documentId + (i ? "?revision=" + r.revisionId : "")}>
    <strong>{t("수정본 {0}", r.number)} {i === 0 && t("최신본")}</strong>
    <span><Author agent={r.agent} source={r.source} mcpClient={r.mcpClient} /> · {formatRelativeTime(r.registeredAt, undefined, locale)}</span>
  </Link>);
}

type Props = { activeTab: number; onTabChange: (index: number) => void; doc: DocumentDetail; references: ReactNode; commits: ReactNode; overlay: boolean; close: () => void; onDelete?: () => void; deleting?: boolean; dirty: boolean };
export function DocumentPanel({ activeTab: index, onTabChange, doc, references, commits, overlay, close, onDelete, deleting, dirty }: Props) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, [overlay]);
  const content = <>
    <div className={styles.tabs}>
      {tabs.map(([name, path], i) => <PanelButton key={name} label={t(name)}
        aria-pressed={index === i} onClick={() => onTabChange(i)}>
        <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden><path d={path}/></svg>
      </PanelButton>)}
      <PanelButton label={t("패널 닫기")} tooltipAlign="end" onClick={close}><PanelIcon /></PanelButton>
    </div>
    <div className={styles.content} onClickCapture={fromDocumentLink(index === 0 ? "backlink" : index === 2 ? "history" : "link")}>
      {/* 커밋 탭은 제목 줄에 관리 버튼을 함께 둔다. */}
      {index !== 3 && <h2>{t(tabs[index]![0])}</h2>}
      {index === 0 && <Backlinks documentId={doc.documentId} documentTitle={doc.title} />}
      {index === 1 && <>{references}<Link className={styles.graph} href={`/repositories/${doc.repositoryId}/graph?document_id=${doc.documentId}`}>{t("링크 그래프에서 보기")} ↗</Link></>}
      {(index === 2 || index === 4) && <History doc={doc} info={index === 4} onDelete={onDelete} deleting={deleting} dirty={dirty} />}
      {index === 3 && commits}
    </div>
  </>;
  return overlay
    ? <dialog ref={dialog} className={styles.panel} aria-label={t("문서 정보")} onCancel={close}
        onClick={e => { if (e.target === e.currentTarget) close(); }}>{content}</dialog>
    : <aside className={styles.panel} aria-label={t("문서 정보")}>{content}</aside>;
}
