"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { useLocale } from "@/i18n/LocaleProvider";
import { usePrefetchDocument } from "../../hooks/use-documents";
import { hasDraftChanges } from "../../model/document-workspace";
import { navigateWithGuard } from "../../model/use-unsaved-guard";
import { DocumentPopover } from "../DocumentPopover/DocumentPopover";
import { useDocumentTabs, useLocalDraft } from "./DocumentTabsProvider";
import styles from "./DocumentTabs.module.scss";

export function DocumentTabs({ repositoryId }: { repositoryId: string }) {
  const { t } = useLocale();
  const { tabs, arriving, close, closeAll, closeDraft } = useDocumentTabs(repositoryId);
  const pathname = usePathname();
  const draftHref = `/repositories/${repositoryId}/documents/new`;
  const { draft } = useLocalDraft(repositoryId);
  const [confirmDraft, setConfirmDraft] = useState<{ all: boolean; confirm: () => void } | null>(null);
  const prefetch = usePrefetchDocument();
  const router = useRouter();
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current!;
    function reveal() {
      const active = el.querySelector<HTMLElement>("[aria-current]");
      const tab = active?.parentElement?.getBoundingClientRect();
      if (!tab) return;
      const bounds = el.getBoundingClientRect();
      if (tab.left < bounds.left) el.scrollLeft += tab.left - bounds.left;
      else if (tab.right > bounds.right) el.scrollLeft += tab.right - bounds.right;
    }
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    reveal();
    return () => observer.disconnect();
  }, [pathname, tabs]);
  function navigate(href: string) {
    if (href !== pathname) navigateWithGuard(href, url => router.push(url));
  }
  // Right after a document is created, its own tab stands in for the emptied draft until the route changes.
  const settling = pathname === draftHref && !hasDraftChanges(draft) ? arriving : null;
  const visible = !settling && (pathname === draftHref || hasDraftChanges(draft))
    ? [...tabs, { documentId: "", title: draft.title.trim() || t("제목 없음") }] : tabs;
  const documents = visible.map(tab => {
    const href = tab.documentId ? "/documents/" + tab.documentId : draftHref;
    return { ...tab, href, active: settling ? tab.documentId === settling : pathname === href };
  });
  const items = documents.map(({ documentId, title, href, active }) => {
    function remove() {
      if (documentId) close(documentId);
      else closeDraft(confirm => setConfirmDraft({ all: false, confirm }));
    }
    return <div key={documentId} className={styles.tab} data-active={active || undefined}
      onMouseDown={event => { if (event.button === 1) event.preventDefault(); }}
      onAuxClick={event => { if (event.button === 1) remove(); }}>
      <button type="button" className={styles.title} title={title} aria-current={active ? "page" : undefined}
        onMouseEnter={() => { if (documentId) void prefetch(documentId); }} onFocus={() => { if (documentId) void prefetch(documentId); }}
        onClick={() => navigate(href)}>{title}</button>
      <button type="button" className={styles.close} aria-label={t("{0} 탭 닫기", title)} onClick={remove}><svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>
    </div>;
  });
  return <>
    <nav className={styles.tabs} aria-label={t("열린 문서")}>
      <div className={styles.strip} ref={strip}>{items}</div>
      <button type="button" className={`${styles.action} ${styles.create}`} title={t("새 문서")} aria-label={t("새 문서")}
        onClick={() => navigate(draftHref)}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M2 8h12M8 2v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>
      <DocumentPopover label={t("열린 문서 목록")} className={styles.action}
        trigger={<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>}>
        {dismiss => <>
          {documents.map(({ documentId, title, href, active }) =>
            <button key={href} type="button" aria-current={active ? "page" : undefined}
              onMouseEnter={() => { if (documentId) void prefetch(documentId); }}
              onClick={() => { dismiss(); navigate(href); }}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                {active && <path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.5" />}
              </svg>
              <span className={styles.menuTitle}>{documentId ? title : t("작성 중 · {0}", title)}</span>
            </button>)}
          <hr className={styles.divider} />
          <button type="button" onClick={() => {
            dismiss();
            if (pathname !== draftHref && hasDraftChanges(draft)) {
              setConfirmDraft({ all: true, confirm: closeAll });
            } else closeAll();
          }}>{t("전체 닫기")}</button>
        </>}
      </DocumentPopover>
    </nav>
    <ConfirmDialog open={Boolean(confirmDraft)} danger
      title={confirmDraft?.all ? t("작성 중인 새 문서도 버릴까요?") : t("저장하지 않은 변경이 있어요")}
      description={confirmDraft && !confirmDraft.all ? draft.title.trim() || t("제목 없음") : undefined}
      confirmLabel={confirmDraft?.all ? "전체 닫기" : "변경 버리기"}
      onCancel={() => setConfirmDraft(null)} onConfirm={() => { setConfirmDraft(null); confirmDraft?.confirm(); }} />
  </>;
}
