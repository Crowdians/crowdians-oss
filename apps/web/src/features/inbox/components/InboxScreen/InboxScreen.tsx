"use client";

import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useState } from "react";
import { BatchButton } from "@/features/inbox/components/BatchButton/BatchButton";
import { DocTypeIcon, DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { Select } from "@/components/ui/Select/Select";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { Button } from "@/components/ui/Button/Button";
import { candidateType, missingTypes } from "@/features/inbox/model/probabilities";
import { needsBatchConfirmation } from "../../model/registration";
import { messages } from "@/constants/messages";
import { AppError } from "@/lib/http/app-error";
import { useRegisterBatch, useSubmissions } from "../../hooks/use-inbox";
import type { DocumentType, InboxSubmission } from "../../model/types";
import { BatchConfirm } from "../BatchConfirm/BatchConfirm";
import { InboxEmptyState } from "../InboxActions/InboxActions";
import { SubmissionCard } from "../SubmissionCard/SubmissionCard";
import styles from "./InboxScreen.module.scss";

function errorMessage(error: unknown) {
  if (error instanceof AppError && error.code === "type_required") return messages.inbox.typeRequired;
  if (error instanceof AppError && (error.status === 409 || error.status === 412)) return messages.inbox.conflict;
  return messages.inbox.registerFailed;
}

export function InboxScreen({ repositoryId }: { repositoryId: string }) {
  const { t: msg } = useLocale();
  const submissionsQuery = useSubmissions(repositoryId);
  const register = useRegisterBatch();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [pendingId, setPendingId] = useState<string | "all" | null>(null);
  // 확인 창이 닫히는 동안 내용이 바뀌지 않도록 등록 대상과 열림 상태를 나눈다.
  const [target, setTarget] = useState<string | "all">("all");
  const [confirming, setConfirming] = useState(false);

  if (submissionsQuery.isLoadingError) {
    return (
      <QueryError title={msg(messages.inbox.loadFailed)} error={submissionsQuery.error} retry={() => submissionsQuery.refetch()} />
    );
  }
  const submissions = submissionsQuery.data ?? [];
  const total = submissions.reduce((sum, s) => sum + s.candidateCount, 0);

  const keyword = search.trim().toLowerCase();
  const visible = submissions.flatMap(submission => {
    const rows = submission.candidates.filter(c =>
      (!type || candidateType(c) === type) && c.title.toLowerCase().includes(keyword));
    return rows.length ? [{ submission, rows }] : [];
  });
  const filtered = visible.reduce((count, group) => count + group.rows.length, 0) < total;
  const options = [{ value: "", label: msg("유형 전체") },
    ...Object.entries(DOCUMENT_TYPE_LABEL).map(([value, label]) => ({
      value, label: msg(label), icon: <DocTypeIcon type={value as DocumentType} />,
    }))];

  const targetsOf = (id: string | "all") => id === "all" ? submissions : submissions.filter(s => s.submissionId === id);

  function run(id: string | "all", confirmedLinkCounts?: Record<string, number>) {
    setPendingId(id);
    const scope = { repositoryId, submissionId: id === "all" ? undefined : id, confirmedLinkCounts };
    register.mutate({ scope, submissions: targetsOf(id) }, { onSettled: () => setPendingId(null) });
  }

  function confirm(id: string | "all") {
    setTarget(id);
    setConfirming(true);
  }

  function registerSubmission(submission: InboxSubmission) {
    if (needsBatchConfirmation(submission)) confirm(submission.submissionId);
    else run(submission.submissionId);
  }

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div className={styles.headingText}>
          <h1 className={styles.title}>{msg("검토함")}</h1>
          <p className={styles.description}>{msg("에이전트가 보낸 작업 기록이에요. 확인하고 등록하면 저장소에 남아요.")}</p>
          {submissions.some(s => s.candidates.some(c => !c.type && c.probabilities)) &&
            <p className={styles.hint}>{msg("유형은 AI 추천이에요. 맞지 않으면 등록하기 전에 바꿔 주세요.")}</p>}
        </div>
        <div className={styles.bulk}>
          <button className={styles.refresh} type="button" aria-label={msg("새로고침")} title={msg("새로고침")}
            disabled={submissionsQuery.isFetching || !!pendingId} onClick={() => void submissionsQuery.refetch()}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 7a6 6 0 1 0-.8 4M14 2.5V7H9.5" />
            </svg>
          </button>
          {total > 0 && <BatchButton missing={missingTypes(submissions)} size="md" loading={pendingId === "all"} disabled={filtered || (pendingId !== null && pendingId !== "all")} aria-haspopup="dialog" onClick={() => confirm("all")}>{msg("모두 등록")} {msg("{0}", total)}</BatchButton>}
        </div>
      </header>
      {submissionsQuery.isRefetchError && <p role="alert" className={styles.error}>{msg(messages.inbox.loadFailed)}</p>}
      {register.isError && <p role="alert" className={styles.error}>{msg(errorMessage(register.error))}</p>}
      {submissionsQuery.isPending ? (
        <Skeleton label={msg("검토함을 불러오는 중")} />
      ) : !submissions.length ? (
        <InboxEmptyState repositoryId={repositoryId} />
      ) : (
        <div className={styles.cards}>
          <div className={styles.toolbar}>
            <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={msg("후보 제목 검색")} aria-label={msg("후보 제목 검색")} />
            <Select aria-label={msg("문서 유형 필터")} options={options} value={type} onChange={setType} />
          </div>
          {!visible.length && <EmptyState filtered title={msg("조건에 맞는 후보가 없어요")} action={
            <Button variant="secondary" onClick={() => { setSearch(""); setType(""); }}>{msg("필터 초기화")}</Button>
          } />}
          {visible.map(({ submission: s, rows }) => (
            <SubmissionCard rows={rows} key={s.submissionId} submission={s} repositoryId={repositoryId} registering={pendingId === s.submissionId} onRegister={registerSubmission} />
          ))}
        </div>
      )}
      <BatchConfirm open={confirming} submissions={targetsOf(target)} onCancel={() => setConfirming(false)}
        onConfirm={counts => { setConfirming(false); run(target, counts); }} />
    </div>
  );
}
