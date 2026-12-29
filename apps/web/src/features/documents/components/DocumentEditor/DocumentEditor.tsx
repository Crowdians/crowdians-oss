"use client";

import { sameCommits } from "@/features/commits/model";
import { CommitLinks } from "@/features/commits/CommitLinks";
import { createPortal } from "react-dom";
import { useDocumentOverlay, useMobile } from "@/lib/hooks/use-mobile";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { formatRelativeTime } from "@/lib/format/relative-time";
import { useLocale } from "@/i18n/LocaleProvider";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { useDocumentTabs } from "../DocumentTabs/DocumentTabsProvider";
import { CopyDocumentLinkButton } from "../DocumentPopover/DocumentPopover";
import { LinkPickerDialog } from "@/features/links/components/LinkPickerDialog/LinkPickerDialog";
import { useLinkLimitConfirmation } from "@/features/links/components/LinkLimit/LinkLimit";
import { documentLinkLimit } from "@/features/links/model/limit";
import { useRegistrationToast } from "@/features/inbox/components/RegistrationToast";
import { useConnectedClients } from "@/features/repository/hooks/use-repository";
import { documentSize } from "../../model/document-size";
import { useBacklinks, useDeleteDocument, useUpdateDocument } from "../../hooks/use-documents";
import { changedLinks, describeDeleteError, describeSaveError, hasTextChanges, withDocumentLink, withWikiLink } from "../../model/edit";
import type { DocumentDetail, LinkedDocument } from "../../model/types";
import { useUnsavedGuard } from "../../model/use-unsaved-guard";
import { deletionNotice } from "../../model/deletion-notice";
import { useDocumentTools } from "../DocumentScreen/DocumentTools";
import { DocumentPanel, PanelIcon } from "../DocumentView/DocumentView";
import { MarkdownView } from "../MarkdownView/MarkdownView";
import { PanelButton } from "../PanelButton/PanelButton";
import { LinkChips } from "../LinkChips/LinkChips";
import { UnsavedChangesDialog } from "../UnsavedChangesDialog/UnsavedChangesDialog";
import { WikiLinkTextarea } from "../WikiLinkTextarea/WikiLinkTextarea";
import styles from "./DocumentEditor.module.scss";

type Props = { current: DocumentDetail; historical: boolean; startEditing: boolean };
type Field = { name: "title" | "markdown"; caret: number };
function clickOffset(event: MouseEvent, source: string) {
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  if (!node || !event.currentTarget.contains(node)) return source.length;
  const start = node.parentElement?.closest<HTMLElement>("[data-offset]")?.dataset.offset;
  const from = Number(start ?? 0);
  const offset = source.indexOf(node.textContent ?? "", from);
  return offset < 0 ? from : offset + selection.anchorOffset;
}

export function DocumentEditor({ current, historical, startEditing }: Props) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const overlay = useDocumentOverlay();
  // 푸터가 없는 모바일에서만 저장 상태를 도구 모음에 보이고, 데스크톱에서는 스크린 리더에만 알린다.
  const mobile = useMobile();
  const toolbar = useDocumentTools();
  const notify = useRegistrationToast();
  const { confirmLimit, limitDialog } = useLinkLimitConfirmation();
  const [panel, setPanel] = useState<boolean>();
  const [drawer, setDrawer] = useState(false);
  const showPanel = overlay ? drawer : panel ?? (!!toolbar && localStorageOpen());
  const [activeTab, setActiveTab] = useState(0);
  function showTab(index: number) {
    setActiveTab(index);
    toggle(true);
  }
  function toggle(open: boolean) {
    if (overlay) return setDrawer(open);
    setPanel(open);
    try { localStorage.setItem("crowdians.note.panel", String(open)); } catch { /* 브라우저 저장 차단 */ }
  }
  const [field, setField] = useState<Field | null>(startEditing ? { name: "markdown", caret: current.markdown.length } : null);
  const [initial] = useState(current);
  const [base, setBase] = useState(current);
  const [draft, setDraft] = useState(current);
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteRevision, setDeleteRevision] = useState<string | null>(null);
  const update = useUpdateDocument(current.documentId);
  const commitSave = useUpdateDocument(current.documentId);
  const remove = useDeleteDocument(current.documentId);
  const busy = update.isPending || commitSave.isPending || remove.isPending || remove.isSuccess;
  const { title, markdown, links, commits } = draft;
  const commitsChanged = !sameCommits(commits, base.commits);
  const linkChanges = changedLinks(links, base.links);
  const dirty = commitsChanged || hasTextChanges(draft, base) || linkChanges !== undefined;
  const { open, rename, close, setDirtyId } = useDocumentTabs(base.repositoryId);
  useEffect(() => {
    if (!historical) open(initial.repositoryId, { documentId: initial.documentId, title: initial.title });
  }, [open, initial, historical]);
  useEffect(() => {
    if (!historical) rename(base.repositoryId, { documentId: base.documentId, title: base.title });
  }, [rename, historical, base.repositoryId, base.documentId, base.title]);
  useEffect(() => {
    if (!dirty) return;
    setDirtyId(base.documentId);
    return () => setDirtyId(null);
  }, [dirty, base.documentId, setDirtyId]);
  const editing = !historical && (field !== null || dirty);
  const guard = useUnsavedGuard(dirty);
  const canSave = Boolean(title.trim() && markdown.trim());
  const leaving = confirming || guard.confirming;
  // 편집 중 백그라운드 조회가 완료되어도 초안과 If-Match 기준은 함께 유지한다.
  if (!dirty && !field && !deleteRevision && !busy && current.revisionId !== base.revisionId) {
    setBase(current);
    setDraft(current);
  }
  function finishEditing() {
    setField(null);
    setDraft(base);
  }
  function cancel() {
    if (dirty) setConfirming(true);
    else finishEditing();
  }
  function leave() {
    setConfirming(false);
    finishEditing();
    update.reset();
    guard.proceed((href, replace) => replace ? router.replace(href) : router.push(href), () => {});
  }
  async function save() {
    if (!dirty || !canSave || busy || historical) return;
    if (!await confirmLimit(linkChanges?.length ?? links.length)) return;
    update.mutate({ headRevisionId: base.revisionId, edit: {
      title: title.trim(), markdown, type: base.type, links: linkChanges?.slice(0, documentLinkLimit),
      ...(commitsChanged && { commits }),
    } }, { onSuccess: () => {
      notify({ message: t("문서를 저장했어요") });
      if (leaving) leave();
      else finishEditing();
    } });
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || document.querySelector("dialog[open]") || leaving || picking || busy) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && (field || dirty)) {
        e.preventDefault();
        save();
      } else if (e.key === "Escape") {
        if (field || dirty) cancel();
        else if (showPanel) toggle(false);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  function editable(name: Field["name"]) {
    if (historical || busy) return {};
    return {
      tabIndex: 0,
      onClick(event: MouseEvent) {
        if ((event.target as Element).closest("a,button,input") || window.getSelection()?.isCollapsed === false) return;
        setField({ name, caret: clickOffset(event, draft[name]) });
      },
      onKeyDown(event: React.KeyboardEvent) {
        if (event.target === event.currentTarget && event.key === "Enter") {
          event.preventDefault();
          setField({ name, caret: draft[name].length });
        }
      },
    };
  }
  const addLink = (link: LinkedDocument) => {
    setDraft(prev => ({ ...prev, links: withDocumentLink(prev.links, link) }));
    setPicking(false);
  };
  const focusTitle = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el || !field) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(field.caret, field.caret);
  }, [field]);
  const backlinks = useBacklinks(base.documentId);
  const clients = useConnectedClients(base.repositoryId);
  const [now, setNow] = useState(Date.now);
  const cliExpiry = clients.data?.reduce((latest, client) =>
    client.kind === "cli" ? Math.max(latest, Date.parse(client.expiresAt) || 0) : latest, 0);
  useEffect(() => {
    if (!cliExpiry || cliExpiry <= now) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(cliExpiry - Date.now(), 2_147_483_647));
    return () => clearTimeout(timer);
  }, [cliExpiry, now]);
  const connected = cliExpiry === undefined ? undefined : cliExpiry > now;
  const size = useMemo(() => documentSize(markdown), [markdown]);
  const status = dirty ? t("저장 안 된 변경 · ⌘ / Ctrl + S")
    : connected === undefined ? t("서버에 저장됨 · CLI 연결 상태 미확인")
    : connected ? t("서버에 저장됨 · CLI 연결됨 (로컬 반영은 crowdians sync로 확인)")
    : t("서버에 저장됨 · 로컬 CLI 미연결");
  return (
    <div className={styles.page}>
      {toolbar && createPortal(<div className={styles.tools} data-wide={showPanel && !overlay}>
        {!historical && <span role="status" className={mobile ? styles.state : styles.announcement} data-dirty={dirty || undefined}>
          {t(update.isPending || commitSave.isPending ? "저장 중" : dirty ? "저장 안 된 변경" : editing ? "편집 중" : "저장됨")}
        </span>}
        {historical && <LinkButton size="sm" variant="secondary" href={"/documents/" + base.documentId}>{t("최신본 보기")}</LinkButton>}
        <CopyDocumentLinkButton documentId={base.documentId} className={styles.tool} />
        {editing && <>
          <Button size="sm" variant="ghost" disabled={update.isPending} onClick={cancel}>{t("취소")}</Button>
          <Button size="sm" disabled={!dirty || !canSave} loading={update.isPending} onClick={save}>{t("저장")}</Button>
        </>}
        {!showPanel && <PanelButton className={styles.tool} label={t("패널 열기")} tooltipAlign="end" onClick={() => toggle(true)}><PanelIcon /></PanelButton>}
      </div>, toolbar)}
      <div className={styles.canvas}>
        <article className={styles.article} onBlur={e => { if (!dirty && e.target instanceof HTMLTextAreaElement && !toolbar?.contains(e.relatedTarget)) finishEditing(); }}>
          {field?.name === "title" ?
            <textarea rows={1} className={styles.title} aria-label={t("제목")} value={title} readOnly={busy}
              ref={focusTitle}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); setField({name:"markdown", caret:0}); } }}
              onChange={e => setDraft({ ...draft, title: e.target.value.replace(/[\r\n]+/g, " ") })} />
            : <h1 className={styles.title} {...editable("title")}>{title}</h1>}
          {update.isError && <p role="alert" className={styles.error}>{t(describeSaveError(update.error))}</p>}
          {remove.isError && <p role="alert" className={styles.error}>{t(describeDeleteError(remove.error))}</p>}
          {field?.name === "markdown"
            ? <WikiLinkTextarea value={markdown} links={links} initialCaret={field.caret} readOnly={busy}
                onChange={value => setDraft(prev => ({ ...prev, markdown: value }))}
                excludeDocumentId={base.documentId} currentRepositoryName={base.repositoryName}
                onLink={target => setDraft(prev => ({ ...prev, links: withWikiLink(prev.links, target) }))} />
            : <div className={styles.body} {...editable("markdown")}><MarkdownView markdown={markdown} links={links} /></div>}
        </article>
        <footer className={styles.status}>
          <button type="button" onClick={() => showTab(0)} title={t("이 문서를 참조하는 문서")}>{t("{0}개 백링크", backlinks.data?.length ?? "—")}</button>
          <button type="button" onClick={() => showTab(2)} title={t("수정 이력")}>
            {t("{0} 수정", formatRelativeTime(base.registeredAt, undefined, locale))}
          </button>
          <span title={t("본문 글자 수")}>{t("{0}자", [...markdown].length)}</span>
          <span title={t("본문 파일 크기 (UTF-8)")}>{size}</span>
          <span role="img" title={status} aria-label={status} data-dirty={dirty || undefined}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {dirty ? <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4" />
                : connected ? <path d="M3 4h18v13H3zM8 21h8m-4-4v4M8 10l3 3 5-5" />
                : <path d="M5 12l5 5L20 7" />}
            </svg>
          </span>
        </footer>
      </div>
      {showPanel && <DocumentPanel activeTab={activeTab} onTabChange={setActiveTab} doc={base} overlay={overlay} close={() => toggle(false)}
        deleting={busy} dirty={dirty}
        onDelete={historical ? undefined : () => {
          remove.reset();
          if (overlay) toggle(false);
          setDeleteRevision(base.revisionId);
        }}
        references={<LinkChips links={links} onAdd={historical || busy ? undefined : () => setPicking(true)}
          onRemove={historical || busy ? undefined : i => setDraft({ ...draft, links: links.filter((_, j) => i !== j) })} />}
        commits={<CommitLinks heading={<h2>{t("커밋")}</h2>} repositoryId={base.repositoryId} context={dirty ? "editor" : "document"} commits={commits} disabled={busy}
          onSave={historical ? undefined : async value => {
            // 저장하지 않은 편집이 있으면 수정본 기준이 어긋나지 않도록 문서와 함께 저장한다.
            if (dirty) setDraft({ ...draft, commits: value });
            else {
              if (!await confirmLimit(base.links.length)) return false;
              await commitSave.mutateAsync({ headRevisionId: base.revisionId, edit: { commits: value } });
            }
          }} />} />}
      {limitDialog}
      {picking && <LinkPickerDialog open contextTitle={title} excludeIds={new Set([base.documentId, ...links.map(l => l.targetDocumentId)])}
        onClose={() => setPicking(false)} onPick={addLink} />}
      <ConfirmDialog
        open={deleteRevision !== null}
        title={t("이 문서를 삭제할까요?")}
        description={t("저장소 설정에서 복구할 수 있어요(무료 7일, 개인 구독 30일). 연결된 컴퓨터의 로컬 사본은 별도로 정리해 주세요.")}
        confirmLabel={t("삭제")}
        danger
        onCancel={() => setDeleteRevision(null)}
        onConfirm={() => {
          if (busy || dirty || !deleteRevision) return;
          setDeleteRevision(null);
          remove.mutate(deleteRevision, {
            onSuccess: () => {
              close(base.documentId, true);
              notify(deletionNotice(base.repositoryId, t));
            },
          });
        }}
      />
      <UnsavedChangesDialog open={leaving} nextRevisionNumber={base.revisionNumber + 1} saving={update.isPending}
        canSave={canSave} error={update.isError ? t(describeSaveError(update.error)) : undefined}
        onContinue={() => { setConfirming(false); guard.clearPending(); }} onDiscard={leave} onSave={save} />
    </div>
  );
}

function localStorageOpen() {
  try { return localStorage.getItem("crowdians.note.panel") !== "false"; } catch { return true; }
}
