"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useState } from "react";
import { PageBar } from "@/components/layout/PageBar/PageBar";
import { Button } from "@/components/ui/Button/Button";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { SearchField } from "@/components/ui/SearchField/SearchField";
import { messages } from "@/constants/messages";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useRepositories } from "../../hooks/use-repositories";
import { DEFAULT_SORT, type Sort } from "../../model/sort";
import { LibraryTabs } from "../LibraryTabs/LibraryTabs";
import { RepositoryTable } from "../RepositoryTable/RepositoryTable";
import styles from "./RepositoryListScreen.module.scss";

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
      <path d="M3.5 8h9M8 3.5v9" />
    </svg>
  );
}

export function RepositoryListScreen() {
  const { t: msg } = useLocale();
  const create = useCreateDialog();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const search = useDebouncedValue(query.trim());
  const repositories = useRepositories(search, sort);
  const items = repositories.data ?? [];
  const searching = search !== "";

  return (
    <>
      <PageBar items={[{ label: msg("홈"), href: "/home" }, { label: msg("전체 저장소 목록") }]} />
      <div className={styles.toolbar}>
        <LibraryTabs current="/repositories" className={styles.tabs} />
        <SearchField label={msg("저장소 검색")} placeholder={msg("검색")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <Button aria-haspopup="dialog" onClick={() => create.open("repository")} size="md"><PlusIcon />{msg("새 저장소 생성")}</Button>
      </div>
      <div className={styles.body}>
        {repositories.isError ? (
          <QueryError title={msg(messages.repositories.loadFailed)} error={repositories.error} retry={() => repositories.refetch()} />
        ) : repositories.isPending ? (
          <Skeleton label={msg("저장소 목록을 불러오는 중")} />
        ) : items.length ? (
          <div className={styles.table}><RepositoryTable items={items} sort={sort} onSortChange={setSort} /></div>
        ) : searching ? (
          <EmptyState filtered title={msg("‘{0}’에 해당하는 저장소가 없어요", search)}
            action={<Button variant="secondary" onClick={() => setQuery("")}>{msg("필터 초기화")}</Button>} />
        ) : (
          <EmptyState title={msg("아직 만든 저장소가 없어요")}
            action={<Button onClick={() => create.open("repository")}><PlusIcon />{msg("새 저장소 생성")}</Button>} />
        )}
      </div>
    </>
  );
}
