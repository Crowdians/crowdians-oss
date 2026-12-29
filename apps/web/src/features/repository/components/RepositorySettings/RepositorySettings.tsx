"use client";

import Image from "next/image";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { Select } from "@/components/ui/Select/Select";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { CountedInput } from "@/components/ui/Input/CountedInput";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { Toast } from "@/components/ui/Toast/Toast";
import { DELETED_DOCUMENTS_ID } from "@/features/documents/model/deletion-notice";
import { useDeletedDocuments, usePurgeDocument, useRestoreDocument } from "@/features/documents/hooks/use-documents";
import type { DeletedDocument } from "@/features/documents/model/types";
import { useDeleteRepository, useSetStartDocument, useUpdateRepository } from "@/features/repositories/hooks/use-repositories";
import type { RepositorySummary } from "@/features/repositories/model/types";
import { Reauthenticate, ReauthResult, requiresReauthentication } from "@/features/session/components/Reauthenticate";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { usePanelDocuments, useRepository } from "../../hooks/use-repository";
import styles from "./RepositorySettings.module.scss";

function RepositoryDetails({ repository }: { repository: RepositorySummary }) {
  const { t } = useLocale();
  const update = useUpdateRepository(repository.id);
  const [name, setName] = useState(repository.name);
  const [description, setDescription] = useState(repository.description ?? "");
  const changed = name.trim() !== repository.name || description.trim() !== (repository.description ?? "");
  return (
    <form className={styles.section} onSubmit={event => {
      event.preventDefault();
      if (changed && name.trim() && !update.isPending) {
        update.mutate({ name: name.trim(), description: description.trim() });
      }
    }}>
      <h2>{t("기본 정보")}</h2>
      <div className={styles.actions}>
        <span className={styles.badge}>{t(repository.visibility === "private" ? "비공개" : "공개")}</span>
        {repository.visibility === "private" && <p>{t("공개 저장소는 추후 지원할 예정이에요.")}</p>}
      </div>
      <CountedInput label={t("저장소 이름")} limit={50} value={name} onChange={setName} />
      <CountedInput label={t("설명 (선택)")} limit={300} multiline value={description} onChange={setDescription} />
      <div className={styles.actions}>
        <Button type="submit" disabled={!name.trim() || !changed} loading={update.isPending}>{t("저장")}</Button>
        {update.isSuccess && !changed && <span role="status">{t("저장소 정보를 저장했어요.")}</span>}
        {update.isError && <span role="alert">{t("저장소 정보를 저장하지 못했어요. 다시 시도해 주세요.")}</span>}
      </div>
    </form>
  );
}

function StartDocument({ repository }: { repository: RepositorySummary }) {
  const { t } = useLocale();
  const documents = usePanelDocuments(repository.id);
  const update = useSetStartDocument(repository.id);
  return (
    <section className={styles.section}>
      <h2>{t("시작 문서")}</h2>
      <p>{t("저장소 개요 상단에 고정할 문서를 선택하세요. 선택하면 바로 저장돼요.")}</p>
      {documents.isPending ? <Skeleton rows={1} /> : documents.isError ?
        <QueryError error={documents.error} retry={() => documents.refetch()} /> :
        <Select className={styles.startSelect} listClassName={styles.startSelectList}
          aria-label={t("시작 문서")} disabled={update.isPending}
          value={(update.isPending ? update.variables : repository.startDocumentId) ?? ""}
          onChange={value => update.mutate(value || null)}
          options={[
            { value: "", label: t("지정 안 함") },
            ...documents.data.map(doc => ({
              value: doc.documentId, label: doc.title,
              content: <span className={styles.option}>
                <Image src={`/assets/icons/type-${doc.type}.svg`} alt="" width={16} height={16} />
                <span>{doc.title}</span>
              </span>,
            })),
          ]} />}
      {update.isError && <p role="alert">{t("시작 문서를 저장하지 못했어요. 다시 시도해 주세요.")}</p>}
    </section>
  );
}

function DeleteRepository({ repository }: { repository: RepositorySummary }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const remove = useDeleteRepository(repository.id);
  if (requiresReauthentication(remove.error)) {
    return <Reauthenticate onClose={() => { remove.reset(); setOpen(false); }} />;
  }
  const warning = t("저장소를 삭제하면 모든 문서에 접근할 수 없고 이 저장소 전용 연결 권한도 해제돼요. 이 작업은 되돌릴 수 없어요.");
  return (
    <section className={styles.section}>
      <h2 className={styles.danger}>{t("저장소 삭제")}</h2>
      <p>{warning}</p>
      <div className={styles.actions}>
        <Button variant="danger" onClick={() => setOpen(true)}>{t("저장소 삭제")}</Button>
      </div>
      <ConfirmDialog open={open} danger title={t("‘{0}’ 저장소를 삭제할까요?", repository.name)}
        description={remove.isError ? t("저장소를 삭제하지 못했어요. 다시 시도해 주세요.") : warning}
        confirmLabel="저장소 삭제" pending={remove.isPending || remove.isSuccess}
        onCancel={() => { setOpen(false); remove.reset(); }} onConfirm={() => remove.mutate()} />
    </section>
  );
}

function DeletedDocuments({ repositoryId }: { repositoryId: string }) {
  const { t, locale } = useLocale();
  const documents = useDeletedDocuments(repositoryId);
  const restore = useRestoreDocument(repositoryId);
  const purge = usePurgeDocument(repositoryId);
  const [target, setTarget] = useState<DeletedDocument | null>(null);
  const error = restore.error ?? purge.error;
  const stale = error instanceof AppError && [404, 412].includes(error.status);
  function reset() { restore.reset(); purge.reset(); }
  if (requiresReauthentication(purge.error)) {
    return <Reauthenticate onClose={() => { reset(); setTarget(null); }} />;
  }
  return <>
    <section id={DELETED_DOCUMENTS_ID} className={styles.section}>
      <h2>{t("삭제된 문서")}</h2>
      <p>{t("삭제한 문서는 무료 계정은 7일, 개인 구독은 30일 동안 수정 이력과 함께 복구할 수 있어요. 보관 중인 문서는 저장 용량에 포함돼요.")}</p>
      {(restore.isError || purge.isError) && <div className={styles.actions} role="alert">
        {purge.isError ? t(stale ? "이미 지워졌거나 삭제 상태가 변경됐어요." : "문서를 완전히 삭제하지 못했어요. 다시 시도해 주세요.")
          : t(stale ? "복구 기간이 지났거나 삭제 상태가 변경됐어요." : "문서를 복구하지 못했어요. 다시 시도해 주세요.")}
        <Button size="sm" variant="secondary" onClick={() => { reset(); void documents.refetch(); }}>{t("목록 새로고침")}</Button>
      </div>}
      {documents.isPending ? <Skeleton rows={2} /> : documents.isError ?
        <QueryError error={documents.error} retry={() => documents.refetch()} /> :
        !documents.data.length ? <p>{t("복구할 문서가 없어요.")}</p> :
        <ul className={styles.deletedList}>{documents.data.map(doc => (
          <li key={doc.documentId}>
            <div><strong>{doc.title}</strong><p>{t("{0}까지 복구 가능", new Date(doc.expiresAt).toLocaleString(locale))}</p></div>
            <span className={styles.deletedActions}>
              <Button variant="secondary" size="sm" disabled={restore.isPending}
                aria-label={t("{0} 복구", doc.title)} onClick={() => { reset(); restore.mutate(doc); }}>{t("복구")}</Button>
              <Button variant="ghost" size="sm" disabled={restore.isPending} aria-haspopup="dialog"
                aria-label={t("{0} 완전히 삭제", doc.title)} onClick={() => { reset(); setTarget(doc); }}>{t("완전히 삭제")}</Button>
            </span>
          </li>
        ))}</ul>}
    </section>
    {restore.isSuccess && <Toast key={restore.variables.documentId} inContent onClose={restore.reset}
      action={<Link href={`/documents/${restore.variables.documentId}`}>{t("문서 보러가기")}</Link>}>
      {t("문서를 복구했어요")}
    </Toast>}
    {purge.isSuccess && <Toast key={purge.variables.documentId} inContent onClose={purge.reset}>{t("문서를 완전히 삭제했어요")}</Toast>}
    {target && <ConfirmDialog open danger title={t("‘{0}’ 문서를 완전히 삭제할까요?", target.title)}
      description={t("모든 수정 이력이 함께 지워지고 복구할 수 없어요. 연결된 컴퓨터의 로컬 사본은 별도로 정리해 주세요.")}
      confirmLabel="완전히 삭제" pending={purge.isPending} onCancel={() => setTarget(null)}
      onConfirm={() => purge.mutate(target, { onSettled: () => setTarget(null) })} />}
  </>;
}

export function RepositorySettings({ repositoryId }: { repositoryId: string }) {
  const { t } = useLocale();
  const repository = useRepository(repositoryId);
  if (repository.isPending) return <Skeleton label={t("저장소를 불러오는 중")} />;
  if (repository.isError) return <QueryError resource="repository" error={repository.error} retry={() => repository.refetch()} />;
  return (
    <div className={styles.page}>
      <h1>{t("저장소 설정")}</h1>
      <ReauthResult />
      <RepositoryDetails key={`details-${repositoryId}`} repository={repository.data} />
      <StartDocument repository={repository.data} />
      <DeletedDocuments repositoryId={repositoryId} />
      <DeleteRepository key={`delete-${repositoryId}`} repository={repository.data} />
    </div>
  );
}
