"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PageBar } from "@/components/layout/PageBar/PageBar";
import { Author, AuthorFilter, authorFilter } from "@/components/ui/Author/Author";
import { Button } from "@/components/ui/Button/Button";
import { DocTypeBadge, DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { Select } from "@/components/ui/Select/Select";
import { LibraryTabs } from "@/features/repositories/components/LibraryTabs/LibraryTabs";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { useDocumentList } from "../../hooks/use-documents";
import type { DocumentFilters, DocumentType } from "../../model/types";
import styles from "./DocumentList.module.scss";

const types = Object.keys(DOCUMENT_TYPE_LABEL) as DocumentType[];

export function DocumentList({ repositoryId }: { repositoryId?: string }) {
  const { t, locale } = useLocale();
  const create = useCreateDialog();
  const params = useSearchParams();
  const sort = params.get("sort") === "title" ? "title" : "updated";
  const order = params.get("order") === "asc" ? "asc" : params.get("order") === "desc" ? "desc" : sort === "title" ? "asc" : "desc";
  const type = types.find((key) => key === params.get("type")) ?? "";
  const agent = authorFilter(params.get("agent"));
  const filtered = Boolean(type || agent);
  const { query, loadMore } = useDocumentList({ repositoryId, sort, order, type, agent });
  const count = query.data?.pages[0]?.count;
  const title = repositoryId ? t("문서") : t("전체 문서");
  const options = ["", ...types].map((value) => {
    const label = value ? t(DOCUMENT_TYPE_LABEL[value as DocumentType]) : t("전체");
    return {
      value,
      label,
      shortLabel: t("유형: {0}", label),
      content: value ? <span className={styles.typeOption}><Image src={`/assets/icons/type-${value}.svg`} alt="" width={16} height={16} />{label}</span> : label,
    };
  });

  function update(changes: Partial<Record<"sort" | "order" | "type" | "agent", string>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(changes)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
  }

  function sortable(field: DocumentFilters["sort"], label: string) {
    const active = field === sort;
    const next = active ? (order === "asc" ? "desc" : "asc") : (field === "title" ? "asc" : "desc");
    return (
      <th scope="col" aria-sort={active ? (order === "asc" ? "ascending" : "descending") : undefined}>
        <button type="button" onClick={() => update({ sort: field, order: next })}>
          {label} <span aria-hidden="true">{active ? (order === "asc" ? "↑" : "↓") : "↕"}</span>
        </button>
      </th>
    );
  }

  return (
    <>
      {!repositoryId && <PageBar items={[{ label: t("홈"), href: "/home" }, { label: title }]} />}
      <section className={styles.page} aria-label={title}>
        {!repositoryId && <LibraryTabs current="/documents" className={styles.tabs} />}
        <header className={styles.header}>
          <h1>{title}{count !== undefined && <span>{count.toLocaleString(locale)}</span>}</h1>
          {(filtered || count !== 0) && <>
            <Select className={styles.type} options={options} aria-label={t("유형 필터")} value={type} onChange={(value) => update({ type: value })} />
            <AuthorFilter value={agent} onChange={(value) => update({ agent: value })} />
          </>}
        </header>
        <div className={styles.scroll}>
          <table aria-label={title}>
            <colgroup>
              <col /><col className={styles.kind} />
              {!repositoryId && <col className={styles.repository} />}
              <col className={styles.author} /><col className={styles.date} /><col className={styles.links} />
            </colgroup>
            <thead><tr>
              {sortable("title", t("제목"))}
              <th scope="col">{t("유형")}</th>
              {!repositoryId && <th scope="col">{t("저장소")}</th>}
              <th scope="col">{t("작성자")}</th>
              {sortable("updated", t("최근 수정"))}
              <th scope="col">{t("링크 수")}</th>
            </tr></thead>
            <tbody>
              {query.data?.pages.flatMap((page) => page.items).map((doc) => (
                <tr key={doc.documentId}>
                  <td><Link href={`/documents/${doc.documentId}`}>{doc.title}</Link></td>
                  <td><DocTypeBadge type={doc.type} /></td>
                  {!repositoryId && <td title={doc.repositoryName}>{doc.repositoryName}</td>}
                  <td><Author agent={doc.agent} source={doc.source} mcpClient={doc.mcpClient} /></td>
                  <td><time dateTime={doc.registeredAt}>{formatRelativeTime(doc.registeredAt, undefined, locale)}</time></td>
                  <td>{doc.linkCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {query.isPending && <Skeleton label={t("문서를 불러오는 중")} />}
        {query.isError ? (
          <QueryError title={t("문서 목록을 불러오지 못했어요")} error={query.error}
            retry={() => query.isFetchNextPageError ? loadMore() : query.refetch()} />
        ) : count === 0 ? (
          <div className={styles.empty}>
            {filtered ? (
              <EmptyState filtered title={t("필터에 맞는 문서가 없어요")} description={t("유형이나 작성자를 바꿔 보세요.")}
                action={<Button variant="secondary" onClick={() => update({ type: "", agent: "" })}>{t("필터 초기화")}</Button>} />
            ) : (
              <EmptyState title={t("아직 문서가 없어요")} description={t("첫 문서를 작성해 저장소에 기록을 남겨 보세요.")}
                action={<Button aria-haspopup="dialog" onClick={() => create.open("document")}>{t("첫 문서 만들기")}</Button>} />
            )}
          </div>
        ) : query.hasNextPage && (
          <Button className={styles.more} variant="secondary" loading={query.isFetchingNextPage} onClick={loadMore}>{t("문서 더 보기")}</Button>
        )}
      </section>
    </>
  );
}
