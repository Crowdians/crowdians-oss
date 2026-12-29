"use client";

import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { RecentDocument } from "../../model/types";
import list from "@/components/ui/RowList/RowList.module.scss";
import styles from "./RecentSection.module.scss";

const VISIBLE_ROWS = 3;

export function RecentSection({ documents }: { documents: RecentDocument[] }) {
  const { t: msg, locale: lang } = useLocale();
  const empty = documents.length === 0;
  return (
    <section className={styles.section}>
      <header className={styles.header}>
        <h2 className={styles.title}>{msg("최근 등록한 문서")}</h2>
        {!empty && <Link href="/documents" className={styles.more}>{msg("전체 보기 ›")}</Link>}
      </header>
      {empty ? (
        <div className={list.preview}>
          <EmptyState title={msg("아직 등록한 문서가 없어요")} />
        </div>
      ) : (
        <ul className={list.preview}>
          {documents.slice(0, VISIBLE_ROWS).map((d) => (
            <li key={d.documentId} className={list.row}>
              <Link href={`/documents/${d.documentId}`} className={list.link}>
                <DocTypeBadge type={d.type} />
                <span className={list.text}>
                  <span className={list.title}>{d.title}</span>
                  <span className={list.meta}>
                    <Author agent={d.agent} source={d.source} mcpClient={d.mcpClient} /><i className={list.dot} />
                    <span className={list.repo}>{d.repositoryName}</span>
                    <i className={list.dot} />
                    <span>{msg("링크")} {msg("{0}개", d.linkCount)}</span>
                  </span>
                </span>
                <time className={list.time} style={{ maxWidth: 94 }} dateTime={d.registeredAt}>{formatRelativeTime(d.registeredAt, undefined, lang)}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
