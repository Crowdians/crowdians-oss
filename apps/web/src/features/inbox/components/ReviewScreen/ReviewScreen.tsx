"use client";

import { useDecisionPolling } from "../../hooks/use-decision-polling";
import { BatchButton } from "../BatchButton/BatchButton";
import { BatchConfirm } from "../BatchConfirm/BatchConfirm";
import { missingTypes } from "../../model/probabilities";
import { needsBatchConfirmation } from "../../model/registration";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { Author } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { ErrorState } from "@/components/ui/ErrorState/ErrorState";
import { messages } from "@/constants/messages";
import { AppError } from "@/lib/http/app-error";
import { formatSubmittedAt } from "@/lib/format/relative-time";
import { useCandidate, useRegisterBatch, useSubmission } from "../../hooks/use-inbox";
import { CandidateEditor } from "../CandidateEditor/CandidateEditor";
import { CandidateRail } from "../CandidateRail/CandidateRail";
import styles from "./ReviewScreen.module.scss";

type Props = { repositoryId: string; submissionId: string; candidateParam?: string };

export function ReviewScreen({ repositoryId, submissionId, candidateParam }: Props) {
  const { t: msg, locale: lang } = useLocale();
  const [openFor, setOpenFor] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  const batch = useRegisterBatch();
  const inboxPath = `/repositories/${repositoryId}/inbox`;
  const submissionQuery = useSubmission(repositoryId, submissionId);
  const submission = submissionQuery.data;
  const currentId = submission ? (submission.candidates.some((c) => c.candidateId === candidateParam) ? candidateParam : submission.candidates[0]?.candidateId) : undefined;
  const candidateQuery = useCandidate(repositoryId, currentId, submissionId);
  const switching = candidateQuery.isPlaceholderData;

  const timedOut = useDecisionPolling(repositoryId, submission, switching ? undefined : candidateQuery.data);

  // 보던 제출의 후보를 모두 처리해 제출이 사라졌다면(이미 불러온 적이 있다면) 검토함으로 돌아간다.
  // 처음부터 없는 제출(오래된 링크, 이미 등록·삭제됨)은 이유를 안내한다.
  const submissionGone = submissionQuery.error instanceof AppError && submissionQuery.error.status === 404;
  const wasLoaded = submission !== undefined && !batch.isSuccess && !batch.isPending && !batch.isError;
  useEffect(() => { if (submissionGone && wasLoaded) router.replace(inboxPath); }, [submissionGone, wasLoaded, router, inboxPath]);

  if (batch.isSuccess) return <Skeleton label={msg("불러오는 중…")} />;
  if ((submissionGone && !wasLoaded) || (batch.error instanceof AppError && batch.error.status === 404)) {
    return <ErrorState kind="missing" title={msg(messages.inbox.submissionMissing)} description={msg(messages.inbox.submissionMissingHint)} action={<LinkButton href={inboxPath} variant="secondary" size="md">{msg("검토함으로 돌아가기")}</LinkButton>} />;
  }

  if (submissionQuery.isError && !submissionGone) {
    return <QueryError title={msg(messages.inbox.loadFailed)} error={submissionQuery.error} retry={() => submissionQuery.refetch()} />;
  }
  if (!submission || submissionGone) return <Skeleton label={msg("후보를 불러오는 중")} />;
  if (!currentId) return <EmptyState title={msg(messages.inbox.emptyTitle)} action={<LinkButton href={inboxPath}>{msg("검토함으로")}</LinkButton>} />;

  if (candidateQuery.isError && !candidateQuery.data) {
    const status = candidateQuery.error instanceof AppError ? candidateQuery.error.status : undefined;
    if (status === 404) return <ErrorState kind="missing" title={msg(messages.inbox.gone)} action={<LinkButton href={inboxPath} variant="secondary">{msg("검토함으로")}</LinkButton>} />;
    return <QueryError resource="candidate" title={msg("후보를 불러오지 못했어요")} error={candidateQuery.error} retry={() => candidateQuery.refetch()} />;
  }

  const missing = missingTypes([submission]);
  const needsConfirmation = needsBatchConfirmation(submission);
  const failed = batch.error instanceof AppError ? batch.error.code : null;
  const typeRequired = failed === "type_required";
  const blocked = switching || batch.isPending || submissionQuery.isFetching || candidateQuery.isFetching;
  const failure = typeRequired ? "유형이 없는 후보가 있어요. 각 후보의 유형을 선택해 주세요."
    : failed === "revision_conflict" ? "문서의 최신 수정본이 변경됐어요. 후보를 다시 확인해 주세요."
    : failed === "stale_version" ? "후보가 변경됐어요. 최신 목록을 확인한 뒤 다시 등록해 주세요."
    : messages.inbox.registerFailed;

  function reload() {
    batch.reset();
    void submissionQuery.refetch();
    void candidateQuery.refetch();
  }

  function registerAll(confirmedLinkCounts?: Record<string, number>) {
    if (!submission || missing || blocked || batch.isError || submission.repositoryId !== repositoryId) return;
    batch.mutate({ scope: { submissionId, repositoryId, confirmedLinkCounts }, submissions: [submission] }, {
      onSuccess: () => router.replace(inboxPath),
    });
  }

  function requestRegister() {
    if (needsConfirmation) setConfirming(true);
    else registerAll();
  }

  const listOpen = openFor === currentId;
  const meta = [msg("후보 {0}개", submission.candidateCount), formatSubmittedAt(submission.submittedAt, undefined, lang)].join(" · ");

  const heading = (dirty: boolean) => (
    <header className={styles.heading}>
      {(batch.isError || (dirty && submission.candidates.length > 1)) && (
        <div role="alert" className={styles.notice}>
          {msg(dirty ? "편집 중인 후보를 먼저 저장하거나 변경을 취소한 뒤 묶음으로 등록해 주세요." : failure)}
          {!dirty && <Button size="sm" variant="secondary" onClick={reload}>{msg("다시 불러오기")}</Button>}
        </div>
      )}
      <div className={styles.summary}>
        <div className={styles.info}>
          <div className={styles.headingRow}>
            <h1 className={styles.title}>{submission.title}</h1>
            <Button className={styles.toggle} size="sm" variant="secondary" aria-expanded={listOpen} onClick={() => setOpenFor(listOpen ? undefined : currentId)}>{msg(listOpen ? "목록 닫기" : "후보 목록")}</Button>
          </div>
          <p className={styles.meta}><Author {...submission} /> · {meta}</p>
        </div>
      </div>
    </header>
  );

  const rail = (dirty: boolean, busy: boolean) => (
    <CandidateRail timedOut={timedOut} submission={submission} currentId={currentId} hrefFor={(id) => `${inboxPath}/${submissionId}?candidate=${id}`}>
      {submission.candidates.length > 1 && (
        <div className={styles.batch}>
          <BatchButton variant="secondary" missing={missing} loading={batch.isPending}
            disabled={busy || dirty || blocked || batch.isError} aria-haspopup={needsConfirmation ? "dialog" : undefined} onClick={requestRegister}>
            {msg("이 제출의 후보 {0}개 모두 등록", submission.candidates.length)}
          </BatchButton>
          <span className={styles.hint}>
            {missing ? msg("유형을 선택하지 않은 후보가 {0}개 있어요.", missing) : msg("이 제출의 후보만 한 번에 등록해요.")}
          </span>
        </div>
      )}
    </CandidateRail>
  );

  return (
    <div className={styles.page} data-list-open={listOpen} inert={batch.isPending}>
        {candidateQuery.data ? (
          <CandidateEditor key={candidateQuery.data.candidateId} repositoryId={repositoryId} submission={submission}
            detail={candidateQuery.data} switching={switching} heading={heading} mainClassName={styles.main}
            rail={rail}
            mobileBatch={submission.candidates.length > 1 ? {
              missing, disabled: blocked || batch.isError, confirms: needsConfirmation, register: requestRegister, loading: batch.isPending,
            } : undefined}
            pendingDecision={!timedOut && candidateQuery.data.decisionStatus === "pending"} />
        ) : (
          <>
            <section className={styles.main} aria-busy="true">
              {heading(false)}
              <Skeleton label={msg("후보를 불러오는 중")} />
            </section>
            {rail(false, true)}
          </>
        )}
      <BatchConfirm open={confirming} submissions={[submission]} disabled={missing > 0 || blocked || batch.isError}
        onCancel={() => setConfirming(false)} onConfirm={counts => { setConfirming(false); registerAll(counts); }} />
    </div>
  );
}
