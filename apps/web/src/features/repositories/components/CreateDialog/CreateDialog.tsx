"use client";

import { useDialogBackdrop } from "@/lib/hooks/use-dialog-backdrop";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button/Button";
import { Select } from "@/components/ui/Select/Select";
import { navigateWithGuard } from "@/features/documents/model/use-unsaved-guard";
import { useSession } from "@/features/session/SessionProvider";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import { useRepositories } from "../../hooks/use-repositories";
import { DEFAULT_SORT } from "../../model/sort";
import { RepositoryCreateForm } from "../RepositoryCreateForm/RepositoryCreateForm";
import type { CreateTab } from "./CreateProvider";
import styles from "./CreateDialog.module.scss";

export function CreateDialog({ initialTab, onClose }: { initialTab: CreateTab; onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [creating, setCreating] = useState(false);
  const backdrop = useDialogBackdrop(onClose, creating);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  function go(path: string) {
    onClose();
    navigateWithGuard(path, href => router.push(href));
  }

  return (
    <dialog {...backdrop} ref={dialog} className={styles.dialog} aria-labelledby="create-heading" onCancel={onClose}>
      <CreatePanel initialTab={initialTab} onClose={onClose} go={go} onBusyChange={setCreating} />
    </dialog>
  );
}

function CreatePanel({ initialTab, onClose, go, onBusyChange }: {
  initialTab: CreateTab;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  go: (path: string) => void;
}) {
  const { t } = useLocale();
  const [documentTab, setDocumentTab] = useState(initialTab === "document");
  const { repositoryId, documentId } = useParams<{ repositoryId?: string; documentId?: string }>();
  const user = useSession();
  const cache = useQueryClient();
  const current = repositoryId ?? cache.getQueryData<{ repositoryId: string }>([user.id, "documents", documentId])?.repositoryId;
  const repositories = useRepositories("", DEFAULT_SORT);
  const [selected, setSelected] = useState("");
  const options = (repositories.data ?? []).map((repo) => ({ value: repo.id, label: repo.name }));
  const defaultTarget = current ?? (options.length === 1 ? options[0]?.value : undefined);
  const target = options.find((option) => option.value === (selected || defaultTarget))?.value ?? "";

  return (
    <div className={styles.content}>
      <header><h2 id="create-heading">{t("새로 만들기")}</h2><button type="button" aria-label={t("닫기")} onClick={onClose}>×</button></header>
      <div className={styles.tabs}>
        <button type="button" aria-pressed={!documentTab} onClick={() => setDocumentTab(false)}>{t("저장소")}</button>
        <button type="button" aria-pressed={documentTab} onClick={() => setDocumentTab(true)}>{t("문서")}</button>
      </div>
      <div hidden={documentTab} className={styles.panel}>
        <RepositoryCreateForm modal onBusyChange={onBusyChange} onCancel={onClose} onCreated={(repo) => go("/repositories/" + repo.id)} />
      </div>
      <div hidden={!documentTab} className={styles.panel}>
        {repositories.isPending ? <Skeleton label={t("저장소 목록을 불러오는 중")} />
          : repositories.isError ? <QueryError title={t("저장소를 불러오지 못했어요")} error={repositories.error} retry={() => repositories.refetch()} />
          : !options.length ? <div className={styles.empty}><p>{t("문서를 만들려면 먼저 저장소를 만들어 주세요.")}</p><Button onClick={() => setDocumentTab(false)}>{t("저장소 만들기")}</Button></div>
          : <div className={styles.form}>
            <div className={styles.field}>
              <span>{t("대상 저장소")}</span>
              <Select portal className={styles.select} aria-label={t("대상 저장소")} options={options} value={target} onChange={setSelected} placeholder={t("저장소 선택")} />
            </div>
            <footer>
              <Button variant="secondary" onClick={onClose}>{t("취소")}</Button>
              <Button disabled={!target} onClick={() => go(`/repositories/${target}/documents/new`)}>{t("다음")}</Button>
            </footer>
          </div>}
      </div>
    </div>
  );
}
