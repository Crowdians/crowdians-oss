"use client";

import { AuthorIcon } from "@/components/ui/Author/Author";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { ReviewSubmission } from "../../model/types";
import list from "@/components/ui/RowList/RowList.module.scss";
import styles from "./ReviewSection.module.scss";

const VISIBLE_ROWS = 3;

type Props = { submissions: ReviewSubmission[] };

export function ReviewSection({ submissions }: Props) {
  const { t: msg, locale: lang } = useLocale();
  const empty = submissions.length === 0;
  const candidateTotal = submissions.reduce((sum, s) => sum + s.candidateCount, 0);
  return (
    <section className={styles.section}>
      <header className={styles.header}>
        <h2 className={styles.title}>{msg("검토함 ({0})", candidateTotal)}</h2>
        {!empty && (
          <div className={styles.actions}>
            <Link href="/review" className={styles.more}>{msg("전체 보기 ›")}</Link>
          </div>
        )}
      </header>
      {empty ? (
        <div className={list.preview}>
          <EmptyState title={msg("에이전트가 보낸 기록이 아직 없어요")} />
        </div>
      ) : (
        <ul className={list.preview}>
          {submissions.slice(0, VISIBLE_ROWS).map((s) => (
            <li key={s.submissionId} className={list.row}>
              <Link href={`/repositories/${s.repositoryId}/inbox/${s.submissionId}`} className={list.link}>
                <AuthorIcon agent={s.agent} mcpClient={s.mcpClient} />
                <span className={list.text}>
                  <span className={list.title}>{s.title}</span>
                  <span className={list.meta}>
                    <span className={list.repo}>{s.repositoryName}</span>
                    <i className={list.dot} />
                    <span>{msg("후보 {0}개", s.candidateCount)}</span>
                  </span>
                </span>
                <time className={list.time} style={{ maxWidth: 112 }} dateTime={s.submittedAt}>{formatRelativeTime(s.submittedAt, undefined, lang)}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
