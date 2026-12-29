"use client";

import { markCreatedDocument } from "@/features/analytics/screen";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button/Button";
import { DOCUMENT_TYPE_LABEL, DocTypeIcon } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { Select } from "@/components/ui/Select/Select";
import { useRepository } from "@/features/repository/hooks/use-repository";
import { useLocale } from "@/i18n/LocaleProvider";
import { useRegistrationToast } from "@/features/inbox/components/RegistrationToast";
import { useCreateDocument, usePrefetchDocument } from "../../hooks/use-documents";
import { buildEdit, describeSaveError, withWikiLink } from "../../model/edit";
import type { DocumentType } from "../../model/types";
import { documentLinkLimit, limitedLinks } from "@/features/links/model/limit";
import { useLinkLimitConfirmation } from "@/features/links/components/LinkLimit/LinkLimit";
import { LinkChips } from "../LinkChips/LinkChips";
import { emptyDraft, hasDraftChanges } from "../../model/document-workspace";
import { useDocumentTabs, useLocalDraft } from "../DocumentTabs/DocumentTabsProvider";
import { useDocumentTools } from "../DocumentScreen/DocumentTools";
import { PropertyRow } from "../PropertyRow/PropertyRow";
import { UnsavedChangesDialog } from "../UnsavedChangesDialog/UnsavedChangesDialog";
import { WikiLinkTextarea } from "../WikiLinkTextarea/WikiLinkTextarea";
import styles from "./NewDocument.module.scss";

export function createSaveGuard() {
  let generation = 0;
  return {
    invalidate() { generation++; },
    begin() {
      const request = ++generation;
      return () => request === generation;
    },
  };
}

export function NewDocument({ repositoryId }: { repositoryId: string }) {
  const { t } = useLocale();
  const router = useRouter();
  const toolbar = useDocumentTools();
  const repository = useRepository(repositoryId);
  const create = useCreateDocument(repositoryId);
  const prefetch = usePrefetchDocument();
  const notify = useRegistrationToast();
  const { confirmLimit, limitDialog } = useLinkLimitConfirmation();
  const { draft, setDraft } = useLocalDraft(repositoryId);
  const { tabs, workspace, closingDraft, setClosingDraft } = useDocumentTabs(repositoryId);
  const [saveGuard] = useState(createSaveGuard);
  useLayoutEffect(() => saveGuard.invalidate, [saveGuard, repositoryId, workspace]);
  useLayoutEffect(() => {
    workspace.settleCreation(repositoryId);
    return () => workspace.settleCreation(repositoryId);
  }, [workspace, repositoryId]);
  const closing = closingDraft?.repo === repositoryId;
  const [submitted, setSubmitted] = useState(draft);
  const dirty = hasDraftChanges(draft);
  const busy = create.isPending || create.isSuccess;
  // The stored draft is cleared as soon as the server responds. Keep showing what was submitted until the document opens.
  const { title, markdown, type } = busy ? submitted : draft;
  const canSave = Boolean(title.trim() && markdown.trim());
  const error = create.isError ? t(describeSaveError(create.error)) : undefined;
  const repositoryPath = `/repositories/${repositoryId}`;

  const closingAll = closing && closingDraft.all;
  const previous = tabs.at(-1);
  const fallback = previous ? "/documents/" + previous.documentId : repositoryPath;
  function closeAll() {
    workspace.closeAll(repositoryId);
    router.replace(repositoryPath);
  }
  function discard() {
    saveGuard.invalidate();
    setClosingDraft(null);
    if (closingAll) return closeAll();
    setDraft(emptyDraft);
    router.replace(fallback);
  }

  useEffect(() => {
    if (closing && !dirty && !busy) {
      setClosingDraft(null);
      if (closingAll) {
        workspace.closeAll(repositoryId);
        router.replace(repositoryPath);
        return;
      }
      workspace.setDraft(repositoryId, emptyDraft);
      router.replace(fallback);
    }
  }, [closing, closingAll, repositoryPath, dirty, busy, setClosingDraft, router, fallback, workspace, repositoryId]);

  async function save() {
    if (!canSave || busy) return;
    if (!await confirmLimit(draft.links.length, "register")) return;
    const isCurrent = saveGuard.begin();
    setSubmitted(draft);
    void create.mutateAsync(buildEdit({ ...draft, links: limitedLinks(draft.links) })).then(async ({ documentId }) => {
      const matches = workspace.completeCreation(repositoryId, draft, documentId);
      const href = `/documents/${documentId}`;
      const onNewDocument = () => location.pathname === repositoryPath + "/documents/new";
      const message = t("문서를 등록했어요");
      const stayed = isCurrent() && matches && onNewDocument();
      if (!stayed || closingAll) {
        notify({ message, link: { href, label: t("문서 보러가기") } });
        if (!isCurrent()) return;
        if (!stayed) {
          workspace.settleCreation(repositoryId);
          create.reset();
          return;
        }
        setClosingDraft(null);
        return closeAll();
      }
      // Load the document first so that neither an empty editor nor a loading screen flashes in between.
      await prefetch(documentId);
      const stillArriving = workspace.arriving(repositoryId) === documentId;
      notify({ message, ...(!stillArriving && { link: { href, label: t("문서 보러가기") } }) });
      if (!isCurrent() || !onNewDocument() || !stillArriving) return;
      setClosingDraft(null);
      markCreatedDocument(documentId);
      router.replace(href);
    }, () => { /* The mutation exposes its error to the editor. */ });
  }

  return (
    <>
      {toolbar && createPortal(<div className={styles.tools}>
        <Button size="sm" disabled={!canSave || busy} loading={busy && !closing} onClick={save}>{t("등록")}</Button>
      </div>, toolbar)}
      <article className={styles.article} onKeyDown={event => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          save();
        }
      }}>
        <input className={styles.title} autoFocus aria-label={t("제목")} placeholder={t("제목을 입력해 주세요")}
          maxLength={500} value={title} readOnly={busy} onChange={event => setDraft({ ...draft, title: event.target.value })} />
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <dl className={styles.properties}>
          <PropertyRow icon="type" label={t("유형")}>
            <Select aria-label={t("문서 유형")} className={styles.type} disabled={busy} value={type}
              options={Object.entries(DOCUMENT_TYPE_LABEL).map(([value, label]) => ({
                value, label: t(label), icon: <DocTypeIcon type={value as DocumentType} />,
              }))}
              onChange={value => setDraft({ ...draft, type: value as DocumentType })} />
          </PropertyRow>
        </dl>
        <WikiLinkTextarea value={markdown} links={draft.links} readOnly={busy} onChange={value => setDraft(prev => ({ ...prev, markdown: value }))}
          excludeDocumentId="" currentRepositoryName={repository.data?.name ?? ""} onLink={target => setDraft(prev => ({ ...prev, links: withWikiLink(prev.links, target) }))}
          placeholder={t("본문을 써 보세요. [[ 를 입력하면 다른 문서를 링크할 수 있어요")} />
        {!busy && draft.links.length >= documentLinkLimit && <details className={styles.references}>
          <summary>{t("참고 문서 관리 ({0}개)", draft.links.length)}</summary>
          <LinkChips links={draft.links} onRemove={index => setDraft(prev => ({ ...prev, links: prev.links.filter((_, i) => i !== index) }))} />
        </details>}
      </article>
      {limitDialog}
      <UnsavedChangesDialog open={closing && dirty} saving={create.isPending} canSave={canSave} error={error}
        description={t("등록을 누르면 새 문서로 저장돼요. 지금 나가면 쓰던 제목·본문·링크는 사라져요.")}
        saveLabel={t("등록하고 나가기")} onContinue={() => setClosingDraft(null)} onSave={save}
        onDiscard={discard} />
    </>
  );
}
