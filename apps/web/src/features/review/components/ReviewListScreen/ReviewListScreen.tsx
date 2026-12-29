"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { Author, AuthorFilter, AuthorIcon, type AuthorFilterValue } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { useMemo, useState } from "react";
import { PageBar } from "@/components/layout/PageBar/PageBar";
import { InboxEmptyState } from "@/features/inbox/components/InboxActions/InboxActions";
import { BatchConfirm } from "@/features/inbox/components/BatchConfirm/BatchConfirm";
import { BatchButton } from "@/features/inbox/components/BatchButton/BatchButton";
import { missingTypes } from "@/features/inbox/model/probabilities";
import { SearchField } from "@/components/ui/SearchField/SearchField";
import { Select, type SelectOption } from "@/components/ui/Select/Select";
import { messages } from "@/constants/messages";
import { AppError } from "@/lib/http/app-error";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { useAllSubmissions, useRegisterShown } from "../../hooks/use-review";
import { applyFilters, candidateTotal, type ReviewSortKey } from "../../model/filter";
import list from "@/components/ui/RowList/RowList.module.scss";
import styles from "./ReviewListScreen.module.scss";

const SORT_OPTIONS: SelectOption[] = [{ value: "created", label: "생성일" }, { value: "candidates", label: "후보수" }];

// 모든 저장소의 검토 대기 제출. 검색·정렬·에이전트 분류를 걸어 보고, 보이는 후보를 추천대로 한 번에 등록한다.
export function ReviewListScreen() {
  const { t: msg, locale: lang } = useLocale();
  const submissions = useAllSubmissions();
  const register = useRegisterShown();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<ReviewSortKey>("created");
  const [agent, setAgent] = useState<AuthorFilterValue>("");
  const [confirming, setConfirming] = useState(false);

  const all = useMemo(() => submissions.data ?? [], [submissions.data]);
  const shown = useMemo(() => applyFilters(all, { q, sort, agent }), [all, q, sort, agent]);
  const total = candidateTotal(shown);

  function registerShown(confirmedLinkCounts: Record<string, number>) {
    setConfirming(false);
    register.mutate({ shown, all, confirmedLinkCounts });
  }
  const registerError = register.isError ? (register.error instanceof AppError && register.error.code === "type_required" ? msg(messages.home.typeRequired) : msg(messages.review.registerFailed)) : null;

  return (
    <>
      <PageBar items={[{ label: msg("전체 검토함") }]} />
      <div className={styles.page}>
        <h1 className={styles.title}>{msg("전체 검토함")}</h1>
        <div className={styles.filters}>
          <SearchField label={msg("검토할 목록 검색")} wrapperClassName={styles.search} placeholder={msg("검색")} value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className={styles.select} aria-label={msg("정렬")} options={SORT_OPTIONS.map((o) => ({ ...o, label: msg(o.label) }))} value={sort} onChange={(v) => setSort(v as ReviewSortKey)} />
          <AuthorFilter value={agent} onChange={setAgent} />
        </div>
        {submissions.isError ? (
          <QueryError title={msg(messages.review.loadFailed)} error={submissions.error} retry={() => submissions.refetch()} />
        ) : submissions.isPending ? (
          <Skeleton label={msg("검토할 목록을 불러오는 중")} />
        ) : all.length === 0 ? (
          <InboxEmptyState />
        ) : (
          <>
            <div className={styles.summaryRow}>
              <p className={styles.summary}>{msg("제출 {0}건 · 후보 {1}개", shown.length, total)}</p>
              <BatchButton missing={missingTypes(shown)} size="md" loading={register.isPending} disabled={total === 0} aria-haspopup="dialog" onClick={() => setConfirming(true)}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m2 8 4 4 8-8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                {msg("모두 등록")} {msg("{0}", total)}
              </BatchButton>
            </div>
            <BatchConfirm open={confirming} submissions={shown} onConfirm={registerShown} onCancel={() => setConfirming(false)} />
            {registerError && <p role="alert" className={styles.error}>{registerError}</p>}
            {shown.length === 0 ? (
              <EmptyState filtered title={msg(messages.review.noMatch)} />
            ) : (
              <ul className={list.list}>
                {shown.map((s) => (
                  <li key={s.submissionId} className={list.row}>
                    <Link href={`/repositories/${s.repositoryId}/inbox/${s.submissionId}`} className={list.link}>
                      <AuthorIcon agent={s.agent} mcpClient={s.mcpClient} />
                      <span className={list.text}>
                        <span className={list.title}>{s.title}</span>
                        <span className={list.meta}>
                          {(s.source || s.mcpClient?.name) && <><Author agent={s.agent} source={s.source} mcpClient={s.mcpClient} hideIcon /><i className={list.dot} /></>}
                          <span className={list.repo}>{s.repositoryName}</span><i className={list.dot} /><span>{msg("후보 {0}개", s.candidateCount)}</span>
                        </span>
                      </span>
                      <time className={list.time} style={{ maxWidth: 112 }} dateTime={s.submittedAt}>{formatRelativeTime(s.submittedAt, undefined, lang)}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </>
  );
}
