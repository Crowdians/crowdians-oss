"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { AuthorFilter, type AuthorFilterValue } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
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
import { SubmissionCard } from "@/features/inbox/components/SubmissionCard/SubmissionCard";
import { needsBatchConfirmation } from "@/features/inbox/model/registration";
import type { InboxSubmission } from "@/features/inbox/model/types";
import { useAllSubmissions, useRegisterShown } from "../../hooks/use-review";
import { applyFilters, candidateTotal, groupByRepository, type ReviewSortKey } from "../../model/filter";
import styles from "./ReviewListScreen.module.scss";

const SORT_OPTIONS: SelectOption[] = [{ value: "created", label: "생성일" }, { value: "candidates", label: "후보수" }];

// 모든 저장소의 검토 대기 제출. 검색·정렬·에이전트 분류를 걸어 보고, 보이는 후보를 추천대로 한 번에 등록한다.
export function ReviewListScreen() {
  const { t: msg } = useLocale();
  const submissions = useAllSubmissions();
  const register = useRegisterShown();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<ReviewSortKey>("created");
  const [agent, setAgent] = useState<AuthorFilterValue>("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [filterExpanded, setFilterExpanded] = useState<Record<string, boolean>>({});
  const [defaultOpenId, setDefaultOpenId] = useState<string>();
  const [targetId, setTargetId] = useState<string>();
  const [confirming, setConfirming] = useState(false);

  const all = useMemo(() => submissions.data ?? [], [submissions.data]);
  const initialGroups = useMemo(() => groupByRepository(all), [all]);
  const firstInitialId = initialGroups[0]?.id;
  if (!defaultOpenId && firstInitialId) setDefaultOpenId(firstInitialId);

  const filtered = q.trim() !== "" || agent !== "";
  const shown = useMemo(() => applyFilters(all, { q, sort, agent }), [all, q, sort, agent]);
  const groups = useMemo(() => groupByRepository(shown), [shown]);
  const fallbackOpenId = groups.some(g => g.id === defaultOpenId) ? defaultOpenId : groups[0]?.id;
  const total = candidateTotal(shown);
  const targets = targetId ? shown.filter(s => s.submissionId === targetId) : shown;

  function updateQuery(next: string) {
    setQ(next);
    setFilterExpanded({});
  }

  function updateAgent(next: AuthorFilterValue) {
    setAgent(next);
    setFilterExpanded({});
  }

  function toggleGroup(id: string, open: boolean) {
    if (filtered) {
      setFilterExpanded(current => ({ ...current, [id]: !open }));
    } else {
      setExpanded(current => ({ ...current, [id]: !open }));
    }
  }

  function requestRegistration(submission?: InboxSubmission) {
    setTargetId(submission?.submissionId);
    if (!submission || needsBatchConfirmation(submission)) {
      setConfirming(true);
    } else {
      register.mutate({ shown: [submission], scope: "submissions", confirmedLinkCounts: {} });
    }
  }

  function registerShown(confirmedLinkCounts: Record<string, number>) {
    setConfirming(false);
    const scope = !targetId && shown.length === all.length ? "all" : "submissions";
    register.mutate({ shown: targets, scope, confirmedLinkCounts });
  }

  const registerError = register.isError ? (register.error instanceof AppError && register.error.code === "type_required" ? msg(messages.home.typeRequired) : msg(messages.review.registerFailed)) : null;

  return (
    <>
      <PageBar items={[{ label: msg("전체 검토함") }]} />
      <div className={styles.page}>
        <h1 className={styles.title}>{msg("전체 검토함")}</h1>
        <div className={styles.filters}>
          <SearchField label={msg("검토할 목록 검색")} wrapperClassName={styles.search} placeholder={msg("검색")} value={q} onChange={(e) => updateQuery(e.target.value)} />
          <Select className={styles.select} aria-label={msg("정렬")} options={SORT_OPTIONS.map((o) => ({ ...o, label: msg(o.label) }))} value={sort} onChange={(v) => setSort(v as ReviewSortKey)} />
          <AuthorFilter value={agent} onChange={updateAgent} />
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
              <BatchButton missing={missingTypes(shown)} size="md" loading={register.isPending && !targetId} disabled={total === 0 || register.isPending} aria-haspopup="dialog" onClick={() => requestRegistration()}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m2 8 4 4 8-8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                {msg("모두 등록")} {msg("{0}", total)}
              </BatchButton>
            </div>
            <BatchConfirm open={confirming} submissions={targets} onConfirm={registerShown} onCancel={() => setConfirming(false)} />
            {registerError && <p role="alert" className={styles.error}>{registerError}</p>}
            {shown.length === 0 && <EmptyState filtered title={msg(messages.review.noMatch)} />}
            {groups.map(({ id, name, submissions }) => {
              const open = filtered ? (filterExpanded[id] ?? true) : (expanded[id] ?? id === fallbackOpenId);
              const count = candidateTotal(submissions);
              return (
                <section key={id} className={styles.group}>
                  <h2>
                    <button type="button" className={styles.toggle} aria-expanded={open}
                      onClick={() => toggleGroup(id, open)}>
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m6 4 4 4-4 4" />
                      </svg>
                      <span className={styles.repository}>{name}</span>
                      <span className={styles.count} role="img" aria-label={msg("후보 {0}개", count)}>{msg("{0}", count)}</span>
                    </button>
                  </h2>
                  {open && submissions.map(submission => (
                    <SubmissionCard key={submission.submissionId} submission={submission} rows={submission.candidates}
                      showTitle onRegister={requestRegistration} disabled={register.isPending}
                      registering={register.isPending && targetId === submission.submissionId} />
                  ))}
                </section>
              );
            })}
          </>
        )}
      </div>
    </>
  );
}
