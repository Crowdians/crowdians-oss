"use client";

import { useScreenActivity } from "@/features/analytics/screen";
import { fromDocumentLink } from "@/features/analytics/activity";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PageBar } from "@/components/layout/PageBar/PageBar";
import { AuthorFilter, authorFilter } from "@/components/ui/Author/Author";
import { DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { Select, type SelectOption } from "@/components/ui/Select/Select";
import { Button } from "@/components/ui/Button/Button";
import { SearchField } from "@/components/ui/SearchField/SearchField";
import { messages } from "@/constants/messages";
import type { DocumentType } from "@/features/home/model/types";
import { useRepositories } from "@/features/repositories/hooks/use-repositories";
import { DEFAULT_SORT } from "@/features/repositories/model/sort";
import { useSearch } from "../../hooks/use-search";
import type { SearchFilters } from "../../model/types";
import { AgentRecallCard } from "../AgentRecallCard/AgentRecallCard";
import { SearchResultList } from "../SearchResultList/SearchResultList";
import styles from "./SearchScreen.module.scss";

const isType = (v: string | null): v is DocumentType => v !== null && v in DOCUMENT_TYPE_LABEL;

// 필터와 검색어는 주소(쿼리)에 둔다. 새로고침·공유·뒤로 가기에서도 같은 결과가 나온다.
export function SearchScreen() {
  const { t: msg } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  const filters: SearchFilters = { agent: authorFilter(params.get("agent")), q: urlQuery, repositoryId: params.get("repository_id") ?? "", type: isType(params.get("type")) ? (params.get("type") as DocumentType) : "", includeRevisions: params.get("revisions") === "1" };
  const [draft, setDraft] = useState(urlQuery);
  // 뒤로 가기 등으로 주소의 검색어가 바뀌면 입력칸도 맞춘다(렌더 중 조정).
  const [syncedQuery, setSyncedQuery] = useState(urlQuery);
  if (syncedQuery !== urlQuery) { setSyncedQuery(urlQuery); setDraft(urlQuery); }

  function update(next: Partial<SearchFilters>) {
    const merged = { ...filters, ...next };
    const qs = new URLSearchParams(params);
    for (const key of ["q", "repository_id", "agent", "type", "revisions"]) qs.delete(key);
    if (merged.q.trim()) qs.set("q", merged.q.trim());
    if (merged.repositoryId) qs.set("repository_id", merged.repositoryId);
    if (merged.agent) qs.set("agent", merged.agent);
    if (merged.type) qs.set("type", merged.type);
    if (merged.includeRevisions) qs.set("revisions", "1");
    router.replace(qs.size ? `${pathname}?${qs}` : pathname, { scroll: false });
  }
  // 입력이 멈추면(300ms) 검색어를 주소에 반영한다.
  useEffect(() => {
    if (draft.trim() === urlQuery.trim()) return;
    const id = setTimeout(() => update({ q: draft }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, urlQuery, filters.agent, filters.repositoryId, filters.type, filters.includeRevisions, params]);

  const repositories = useRepositories("", DEFAULT_SORT);
  const search = useSearch(filters);
  const scope = filters.includeRevisions ? "history" : "latest";
  useScreenActivity("search_performed", urlQuery.trim() ? scope + "/" + urlQuery.trim() : "",
    search.isSuccess && draft.trim() === urlQuery.trim(), { scope });
  const repoOptions: SelectOption[] = useMemo(
    () => [{ value: "", label: msg("전체"), shortLabel: msg("저장소: 전체") }, ...(repositories.data ?? []).map((r) => ({ value: r.id, label: r.name, shortLabel: msg("저장소: {0}", r.name) }))],
    [repositories.data, msg],
  );
  const typeOptions: SelectOption[] = [
    { value: "", label: msg("전체"), shortLabel: msg("유형: 전체") },
    ...(Object.entries(DOCUMENT_TYPE_LABEL) as [DocumentType, string][]).map(([value, key]) => {
      const label = msg(key);
      return {
        value,
        label,
        shortLabel: msg("유형: {0}", label),
        content: <span className={styles.typeOption}><Image src={`/assets/icons/type-${value}.svg`} alt="" width={16} height={16} />{label}</span>,
      };
    }),
  ];
  const connectHref = filters.repositoryId ? `/repositories/${filters.repositoryId}/connect/cli` : "/repositories";
  const hasQuery = filters.q.trim() !== "";
  const widen = filters.repositoryId
    ? <Button variant="secondary" size="sm" onClick={() => update({ q: draft, repositoryId: "" })}>{msg("전체에서 찾기")}</Button>
    : undefined;

  return (
    <>
      <PageBar items={[{ label: msg("검색") }]} />
      <div className={styles.page} onClickCapture={fromDocumentLink("search")}>
        <div className={styles.main}>
          <div className={styles.searchRow}>
            <SearchField label={msg("문서 검색")} wrapperClassName={styles.search} value={draft} placeholder={msg("제목이나 본문으로 검색")} autoFocus onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") update({ q: draft }); }} />
            {draft && <button type="button" className={styles.clear} aria-label={msg("검색어 지우기")} onClick={() => { setDraft(""); update({ q: "" }); }}>×</button>}
          </div>
          <div className={styles.filters}>
            {repositories.isError ? <QueryError error={repositories.error} retry={() => repositories.refetch()} /> :
              repositories.isPending ? <Skeleton rows={1} /> :
              <Select className={styles.filter} aria-label={msg("저장소 필터")} options={repoOptions} value={filters.repositoryId} onChange={(v) => update({ repositoryId: v })} />}
            <Select className={styles.filter} aria-label={msg("유형 필터")} options={typeOptions} value={filters.type} onChange={(v) => update({ type: v as DocumentType | "" })} />
            <AuthorFilter value={filters.agent} onChange={(agent) => update({ agent })} />
            <label className={styles.check}><input type="checkbox" checked={filters.includeRevisions} onChange={(e) => update({ includeRevisions: e.target.checked })} />{msg("지난 수정본 포함")}</label>
            {hasQuery && search.isSuccess && <span className={styles.count}>{msg("결과")} {msg("{0}개", search.data.count)}</span>}
          </div>
          {!hasQuery ? (
            <p className={styles.hint}>{msg(filters.repositoryId ? "검색어를 입력하면 선택한 저장소의 문서를 찾아요." : "검색어를 입력하면 모든 저장소의 문서를 한 번에 찾아요.")}</p>
          ) : search.isError ? (
            <QueryError title={msg(messages.search.failed)} error={search.error} retry={() => search.refetch()} />
          ) : !search.data ? (
            <Skeleton label={msg("검색 중")} />
          ) : search.data.count === 0 ? (
            <EmptyState filtered title={`‘${filters.q.trim()}${msg("’과 맞는 문서가 없어요")}`}
              description={msg("다른 낱말로 찾거나, 지난 수정본 포함을 켜서 예전 내용까지 찾아보세요.")} action={widen} />
          ) : (
            <SearchResultList items={search.data.items} includeRevisions={filters.includeRevisions} />
          )}
        </div>
        <AgentRecallCard query={filters.q} connectHref={connectHref} />
      </div>
    </>
  );
}
