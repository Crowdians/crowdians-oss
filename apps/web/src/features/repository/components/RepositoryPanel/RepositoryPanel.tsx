"use client";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { useLinkLimitConfirmation } from "@/features/links/components/LinkLimit/LinkLimit";
import { useDocumentTabs } from "@/features/documents/components/DocumentTabs/DocumentTabsProvider";
import { CopyDocumentLink, DocumentPopover, MenuIcon } from "@/features/documents/components/DocumentPopover/DocumentPopover";
import { useDeleteDocument, useDeleteRevision, useDuplicateDocument, usePrefetchDocument } from "@/features/documents/hooks/use-documents";
import { describeDeleteError } from "@/features/documents/model/edit";
import { messages } from "@/constants/messages";
import { useLocale } from "@/i18n/LocaleProvider";
import { isStorageFull } from "@/lib/http/app-error";
import { navigateWithGuard } from "@/features/documents/model/use-unsaved-guard";
import { deletionNotice } from "@/features/documents/model/deletion-notice";
import { useRecentRegistrations, useRegistrationToast } from "@/features/inbox/components/RegistrationToast";
import { useState } from "react";
import { Author, AuthorFilter, type AuthorFilterValue } from "@/components/ui/Author/Author";
import clsx from "clsx";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSubmissions } from "@/features/inbox/hooks/use-inbox";
import { candidateTotal } from "@/features/review/model/filter";
import { usePanelDocuments } from "../../hooks/use-repository";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { repositoryNavigation, sectionFor } from "../../model/crumb";
import styles from "./RepositoryPanel.module.scss";

export function RepositoryPanel({ repositoryId, onAction }: { repositoryId: string; onAction?: () => void }) {
  const { t: msg } = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [author, setAuthor] = useState<AuthorFilterValue>("");
  const [deleteId, setDeleteId] = useState("");
  const { close, dirtyId } = useDocumentTabs(repositoryId);
  const prefetch = usePrefetchDocument();
  const { confirmLimit, limitDialog } = useLinkLimitConfirmation();
  const duplicate = useDuplicateDocument(repositoryId, count => confirmLimit(count, "duplicate"));
  const revision = useDeleteRevision();
  const remove = useDeleteDocument(deleteId);
  const documents = usePanelDocuments(repositoryId, author);
  const notify = useRegistrationToast();
  const recent = useRecentRegistrations();
  const items = documents.data ?? [];
  const submissions = useSubmissions(repositoryId);
  const inboxCandidateCount = submissions.data ? candidateTotal(submissions.data) : 0;
  const base = `/repositories/${repositoryId}`;
  const selected = sectionFor(pathname);

  function openNewDocument() {
    onAction?.();
    navigateWithGuard(`${base}/documents/new`, href => router.push(href));
  }

  return (
    <aside className={styles.root} aria-label={msg("저장소 탐색")}>
      <nav className={styles.menus} aria-label={msg("저장소 탐색")}>
        {repositoryNavigation.filter(item => item.slug !== "documents").map(({ slug, label, icon }) => (
          <Link key={slug} className={styles.tab} href={slug ? `${base}/${slug}` : base}
            aria-current={slug === selected.slug ? "page" : undefined}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
            {msg(label)}
            {slug === "inbox" && !submissions.isError && inboxCandidateCount > 0 &&
              <span className={styles.badge}>{inboxCandidateCount}</span>}
          </Link>
        ))}
      </nav>
      {submissions.isError && <QueryError title={msg("검토함을 불러오지 못했어요")} error={submissions.error} retry={() => submissions.refetch()} />}
      <section className={styles.section} data-document-list>
        <header className={styles.caption}>
          <span className={styles.captionTitle}>
            <span>{msg("문서 목록")}</span>
            {documents.isSuccess && <strong className={styles.count}>{items.length}</strong>}
          </span>
          <button type="button" onClick={openNewDocument} className={styles.iconButton} aria-label={msg("새 문서")} title={msg("새 문서")}>
            <Image src="/assets/icons/document-new.svg" alt="" width={16} height={16} />
          </button>
        </header>
        <div className={styles.filter}>
          <AuthorFilter wide value={author} onChange={setAuthor} />
        </div>
        {documents.isPending && <Skeleton rows={3} />}
        {documents.isError && <QueryError title={msg("문서 목록을 불러오지 못했어요")} error={documents.error} retry={() => documents.refetch()} />}
        {documents.isSuccess && !items.length && <p className={styles.caption}>{msg(author ? "조건에 맞는 문서가 없어요" : "아직 문서가 없어요")}</p>}
        {remove.isError && <p role="alert" className={styles.error}>{msg(describeDeleteError(remove.error))}</p>}
        <ul className={styles.list}>
          {items.map((doc) => {
            const href = `/documents/${doc.documentId}`;
            const active = pathname === href;
            return (
              <li key={doc.documentId} className={styles.row}>
                <Link href={href} onMouseEnter={() => prefetch(doc.documentId)} onFocus={() => prefetch(doc.documentId)}
                  aria-current={active ? "page" : undefined} className={clsx(styles.doc, styles.document, active && styles.docActive)}>
                  <Image src={`/assets/icons/type-${doc.type}.svg`} alt="" width={16} height={16} />
                  <span className={styles.detail}><span className={styles.docTitle}>{doc.title}</span><Author agent={doc.agent} source={doc.source} mcpClient={doc.mcpClient} /></span>
                  {!active && recent.includes(doc.documentId) && <i role="img" aria-label={msg("방금 등록한 문서")} className={styles.recent} />}
                </Link>
                <DocumentPopover placement="right-start" label={msg("{0} 더보기", doc.title)} className={styles.more} trigger="⋯">
                  {dismiss => <>
                    <CopyDocumentLink documentId={doc.documentId} />
                    <button role="menuitem" type="button" disabled={duplicate.isPending} onClick={() => {
                      duplicate.mutate({ documentId: doc.documentId, suffix: msg(" (복사본)") }, { onSuccess: result => {
                        dismiss();
                        if (result) notify({ message: msg("문서를 복제했어요"), link: { href: "/documents/" + result.documentId, label: msg("문서 보러가기") } });
                      } });
                    }}><MenuIcon name="copy" />{msg("문서 복제")}</button>
                    <button role="menuitem" type="button" className={styles.delete} disabled={remove.isPending || dirtyId === doc.documentId}
                      onClick={() => { dismiss(); remove.reset(); setDeleteId(doc.documentId); revision.mutate(doc.documentId); }}><MenuIcon name="trash" />{msg("삭제")}</button>
                    {dirtyId === doc.documentId && <p>{msg("삭제하려면 먼저 변경 내용을 저장하거나 취소해 주세요.")}</p>}
                    {duplicate.isError && duplicate.variables.documentId === doc.documentId &&
                      <p role="alert">{msg(isStorageFull(duplicate.error) ? messages.usage.storageFull : "문서를 복제하지 못했어요. 다시 시도해 주세요.")}</p>}
                  </>}
                </DocumentPopover>
              </li>
            );
          })}
        </ul>
      </section>
      {limitDialog}
      {deleteId && <ConfirmDialog open title={msg("이 문서를 삭제할까요?")}
        pending={remove.isPending} confirmDisabled={!revision.isSuccess || dirtyId === deleteId}
        description={revision.isPending ? msg("문서를 불러오는 중") : revision.isError ? msg("문서를 불러오지 못했어요") : msg("저장소 설정에서 복구할 수 있어요(무료 7일, 개인 구독 30일). 연결된 컴퓨터의 로컬 사본은 별도로 정리해 주세요.")}
        confirmLabel={msg("삭제")} danger onCancel={() => { if (!remove.isPending) setDeleteId(""); }}
        onConfirm={() => {
          if (!revision.isSuccess || remove.isPending || dirtyId === deleteId) return;
          remove.mutate(revision.data, { onSuccess: () => {
            close(deleteId, true);
            // The mobile drawer would cover the notice, so close it for every deletion.
            onAction?.();
            notify(deletionNotice(repositoryId, msg));
          }, onSettled: () => setDeleteId("") });
        }} />}
    </aside>
  );
}
