"use client";

import { Button } from "@/components/ui/Button/Button";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

import { Author, AuthorIcon } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import list from "@/components/ui/RowList/RowList.module.scss";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { DocumentSummary, ReviewSubmission } from "../../model/types";
import { SectionHeader } from "../SectionHeader/SectionHeader";
import styles from "./OverviewLists.module.scss";

const VISIBLE_ROWS = 3;

export function RecentDocuments({ documents, repositoryId }: { documents: DocumentSummary[]; repositoryId: string }) {
  const { t: msg, locale: lang } = useLocale();
  const create = useCreateDialog();
  return (
    <section className={styles.section}>
      <SectionHeader title={msg("최근 문서")} more={msg("목록 열기")} href={documents.length > 0 ? `/repositories/${repositoryId}?panel=documents` : undefined} />
      {documents.length === 0 ? (
        <div className={list.preview}>
          <EmptyState title={msg("아직 등록한 문서가 없어요")} action={<Button aria-haspopup="dialog" onClick={() => create.open("document")}>{msg("첫 문서 만들기")}</Button>} />
        </div>
      ) : (
        <ul className={list.list}>
          {documents.slice(0, VISIBLE_ROWS).map((d) => (
            <li key={d.documentId} className={list.row}>
              <Link href={`/documents/${d.documentId}`} className={list.link}>
                <DocTypeBadge type={d.type} />
                <span className={list.text}>
                  <span className={list.title}>{d.title}</span>
                  <span className={list.meta}>
                    <Author agent={d.agent} source={d.source} mcpClient={d.mcpClient} /><i className={list.dot} />
                    <span>{msg("링크")} {msg("{0}개", d.linkCount)}</span>
                  </span>
                </span>
                <time className={list.time} style={{ maxWidth: 114 }} dateTime={d.registeredAt}>{formatRelativeTime(d.registeredAt, undefined, lang)}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PendingSubmissions({ submissions, repositoryId }: { submissions: ReviewSubmission[]; repositoryId: string }) {
  const { t: msg, locale: lang } = useLocale();
  return (
    <section className={styles.section}>
      <SectionHeader title={msg("검토 대기")} href={submissions.length > 0 ? `/repositories/${repositoryId}/inbox` : undefined} />
      {submissions.length === 0 ? (
        <div className={list.preview}>
          <EmptyState title={msg("에이전트가 보낸 기록이 아직 없어요")} />
        </div>
      ) : (
        <ul className={list.list}>
          {submissions.slice(0, VISIBLE_ROWS).map((s) => (
            <li key={s.submissionId} className={list.row}>
              <Link href={`/repositories/${repositoryId}/inbox/${s.submissionId}`} className={list.link}>
                <AuthorIcon agent={s.agent} mcpClient={s.mcpClient} />
                <span className={list.text}>
                  <span className={list.title}>{s.title}</span>
                  <span className={list.meta}>
                    {(s.source || s.mcpClient?.name) && <><Author agent={s.agent} source={s.source} mcpClient={s.mcpClient} hideIcon /><i className={list.dot} /></>}
                    <span>{msg("후보 {0}개", s.candidateCount)}</span>
                  </span>
                </span>
                <time className={list.time} style={{ maxWidth: 140 }} dateTime={s.submittedAt}>{formatRelativeTime(s.submittedAt, undefined, lang)}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
