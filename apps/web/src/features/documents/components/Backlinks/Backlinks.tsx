"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import Link from "next/link";
import { cleanSnippet } from "@/features/search/model/clean-snippet";
import { useBacklinks } from "../../hooks/use-documents";
import styles from "./Backlinks.module.scss";

// 스니펫에서 이 문서 제목이 나온 곳을 굵게 밑줄로 보여 준다. [[ ]]와 마크다운 기호는 걷어 낸다.
function highlight(raw: string, documentTitle: string) {
  const snippet = cleanSnippet(raw);
  const lower = snippet.toLowerCase();
  // [[ ]]로 감싸 정리하면 "1. 제목"의 번호가 목록 기호로 지워지지 않아 위키링크 안의 표기와 같아진다.
  // 발췌가 제목으로 시작하면 번호가 지워지므로 감싸지 않은 표기도 찾는다.
  const title = [`[[${documentTitle}]]`, documentTitle].map(cleanSnippet).find((t) => t && lower.includes(t.toLowerCase()));
  if (!title) return snippet;
  const index = lower.indexOf(title.toLowerCase());
  return <>{snippet.slice(0, index)}<mark className={styles.mark}>{snippet.slice(index, index + title.length)}</mark>{snippet.slice(index + title.length)}</>;
}

export function Backlinks({ documentId, documentTitle }: { documentId: string; documentTitle: string }) {
  const { t: msg } = useLocale();
  const query = useBacklinks(documentId);
  if (query.isPending) return <Skeleton label={msg("백링크")} rows={1} />;
  if (query.isError) return <QueryError title={msg("백링크를 불러오지 못했어요")} error={query.error} retry={() => query.refetch()} />;
  const items = query.data;
  if (items.length === 0) return <p>{msg("연결된 백링크가 없어요.")}</p>;
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.documentId}>
          <Link href={`/documents/${item.documentId}`} className={styles.item}>
            <span className={styles.head}><Image src={`/assets/icons/type-${item.type}.svg`} alt={item.type} width={16} height={16} />{item.title}</span>
            <span className={styles.snippet}>{highlight(item.snippet, documentTitle)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
