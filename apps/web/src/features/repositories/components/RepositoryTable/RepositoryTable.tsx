"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import clsx from "clsx";
import Link from "next/link";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { nextSort, type Sort, type SortKey } from "../../model/sort";
import type { RepositorySummary } from "../../model/types";
import styles from "./RepositoryTable.module.scss";

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "name", label: "저장소 이름", className: styles.nameCol },
  { key: "documents", label: "문서 수" },
  { key: "pending", label: "검토 대기" },
  { key: "updated", label: "마지막 업데이트" },
];

function Chevron({ active, ascending }: { active: boolean; ascending: boolean }) {
  return (
    <svg className={clsx(styles.chevron, active && styles.chevronActive, active && ascending && styles.chevronUp)} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6l4 4 4-4" />
    </svg>
  );
}

function LockIcon() {
  const { t: msg } = useLocale();
  return (
    <svg className={styles.lock} width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="var(--color-muted)" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={msg("비공개")}>
      <rect x="2.5" y="6" width="9" height="6" rx="1.5" />
      <path d="M4.5 6V4.5a2.5 2.5 0 0 1 5 0V6" />
    </svg>
  );
}

type Props = { items: RepositorySummary[]; sort: Sort; onSortChange: (sort: Sort) => void };

export function RepositoryTable({ items, sort, onSortChange }: Props) {
  const { t: msg, locale: lang } = useLocale();
  return (
    <table className={styles.table}>
      <colgroup><col /><col className={styles.numCol} /><col className={styles.numCol} /><col className={styles.numCol} /></colgroup>
      <thead>
        <tr>
          {COLUMNS.map((column) => {
            const active = sort.key === column.key;
            return (
              <th key={column.key} scope="col" className={column.className} aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
                <button type="button" className={styles.sort} onClick={() => onSortChange(nextSort(sort, column.key))}>
                  {msg(column.label)}
                  <Chevron active={active} ascending={sort.direction === "asc"} />
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {items.map((repo) => (
          <tr key={repo.id}>
            <td className={styles.nameCell}>
              <Link href={`/repositories/${repo.id}`} className={styles.nameLink}>
                <span>{repo.name}</span>
                {repo.visibility === "private" && <LockIcon />}
              </Link>
            </td>
            <td>{msg("{0}개", repo.documentCount)}</td>
            <td>{msg("{0}건", repo.pendingCount)}</td>
            <td><time dateTime={repo.updatedAt}>{formatRelativeTime(repo.updatedAt, undefined, lang)}</time></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
