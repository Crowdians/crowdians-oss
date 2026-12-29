import { useRef } from "react";
import { Button } from "@/components/ui/Button/Button";
import { ProgressBar } from "@/components/ui/ProgressBar/ProgressBar";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { messages } from "@/constants/messages";
import { usePurgeAll, usePurgePreview } from "@/features/documents/hooks/use-documents";
import { useHome } from "@/features/home/hooks/use-home";
import { Reauthenticate, ReauthResult, requiresReauthentication } from "@/features/session/components/Reauthenticate";
import { useLocale } from "@/i18n/LocaleProvider";
import { formatBytes, ratio } from "@/lib/format/bytes";
import { AppError } from "@/lib/http/app-error";
import styles from "./UsagePanel.module.scss";

export function UsagePanel({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const home = useHome();
  const preview = usePurgePreview();
  const purge = usePurgeAll();
  const { t, locale } = useLocale();
  const submitting = useRef(false);
  const confirmed = preview.data;
  const hasItems = confirmed && confirmed.deletedDocuments + confirmed.deletedRepositories > 0;
  const amount = confirmed && t("문서 {0}개 · 저장소 {1}개 · {2}", confirmed.deletedDocuments, confirmed.deletedRepositories, formatBytes(confirmed.restorableBytes, locale));

  function back() {
    preview.reset();
    purge.reset();
  }

  function empty() {
    if (!confirmed || submitting.current) return;
    submitting.current = true;
    onBusyChange(true);
    preview.reset();
    purge.mutate(confirmed.etag, {
      onSettled: (_, error) => {
        submitting.current = false;
        onBusyChange(false);
        if (!requiresReauthentication(error)) preview.mutate("status");
      },
    });
  }

  if (requiresReauthentication(purge.error)) {
    return <Reauthenticate onBusyChange={onBusyChange} onClose={purge.reset} />;
  }

  if (purge.isPending || preview.isPending) return <div className={styles.confirm}>
    <p role="status">{purge.isPending ? t("삭제한 항목을 비우고 있어요.") : t("남은 항목을 확인하고 있어요.")}</p>
  </div>;

  if (preview.isError) {
    const busy = preview.error instanceof AppError && preview.error.code === "purge_in_progress";
    return <div className={styles.confirm}>
      {busy ? <p role="status">{t("아직 비우는 중이에요. 잠시 후 진행 상황을 확인해 주세요.")}</p>
        : <p role="alert">{t("정보를 불러오지 못했어요")}</p>}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={back}>{t("돌아가기")}</Button>
        <Button onClick={() => preview.mutate("status")}>{t("진행 상황 확인")}</Button>
      </div>
    </div>;
  }

  if (confirmed && (!purge.isIdle || !hasItems)) {
    const stale = purge.error instanceof AppError && [412, 428].includes(purge.error.status);
    let message;
    if (!hasItems) {
      message = purge.isSuccess ? t("삭제한 문서와 저장소를 모두 비웠어요.") : t("현재 비울 항목이 없어요.");
    } else if (purge.isError) {
      message = stale ? t("삭제 대상이 바뀌어 비우지 않았어요. 남은 항목을 다시 확인해 주세요.")
        : t("일부 항목은 이미 삭제됐을 수 있어요. 남은 항목을 다시 확인해 주세요.");
    } else {
      message = t("비우기를 마쳤어요. 남은 항목을 확인해 주세요.");
    }
    return <div className={styles.confirm}>
      <p role={hasItems && purge.isError ? "alert" : "status"}>{message}</p>
      {hasItems && <p className={styles.amount}>{amount}</p>}
      <div className={styles.actions}>
        <Button variant="secondary" onClick={back}>{t("돌아가기")}</Button>
        {hasItems && <Button onClick={purge.reset}>{t("남은 항목 확인")}</Button>}
      </div>
    </div>;
  }

  if (confirmed) return <div className={styles.confirm}>
    <h3>{t("삭제한 문서와 저장소를 모두 비울까요?")}</h3>
    <p className={styles.amount}>{amount}</p>
    <p>{t("모든 수정 이력이 함께 지워지고 복구할 수 없어요. 연결된 컴퓨터의 로컬 사본은 별도로 정리해 주세요.")}</p>
    <div className={styles.actions}>
      <Button variant="secondary" onClick={back}>{t("취소")}</Button>
      <Button variant="danger" onClick={empty}>{t("모두 비우기")}</Button>
    </div>
  </div>;

  if (home.isError) return <QueryError error={home.error} retry={() => home.refetch()} />;
  if (!home.data) return <Skeleton rows={3} />;
  const { documents, storage, agentReads } = home.data;
  const documentLabel = locale === "en" ? "Total documents" : t("전체 문서");
  const deletable = storage.deletedDocuments + storage.deletedRepositories > 0;

  return <>
    <ReauthResult section="usage" />
    <div className={styles.usage}>
      <h3>{documentLabel}<span>{documents.count.toLocaleString(locale)} / {t("{0}개", documents.limit)}</span></h3>
      <ProgressBar label={documentLabel} value={ratio(documents.count, documents.limit)} />
    </div>
    <div className={styles.usage}>
      <h3>{t("기록 공간")}<span>{formatBytes(storage.usedBytes, locale)} / {formatBytes(storage.limitBytes, locale)}</span></h3>
      <ProgressBar label={t("기록 공간")} value={ratio(storage.usedBytes, storage.limitBytes)} />
      {([
        ["current", "현재 문서"],
        ["history", "과거 수정 이력"],
        ["inbox", "검토함 후보"],
        ["restorable", "복원 대기 문서"],
      ] as const).map(([key, label]) => (
        <p className={styles.usageHelp} key={key}>
          <span>{t(label)}{key === "restorable" && deletable && <Button variant="secondary" size="sm"
            onClick={() => preview.mutate("confirm", { onSuccess: (data) => {
              if (!data.deletedDocuments && !data.deletedRepositories) void home.refetch();
            } })}>{t("모두 비우기")}</Button>}</span>
          <span>{formatBytes(storage.breakdown[key], locale)}</span>
        </p>
      ))}
    </div>
    <div className={styles.usage}>
      <h3>{t(messages.usage.sharedReads)}<span>{agentReads.used.toLocaleString(locale)} / {t("{0}회", agentReads.limit)}</span></h3>
      <ProgressBar label={t(messages.usage.sharedReads)} value={ratio(agentReads.used, agentReads.limit)} />
      <div className={styles.usageHelp}>
        <p>{t(messages.usage.sharedReadsHelp)}</p>
        <p className={styles.usageReset}>{t("매주 월요일 00:00 (KST) 초기화")}</p>
      </div>
    </div>
  </>;
}
