"use client";

import { useMobile } from "@/lib/hooks/use-mobile";
import { useRegistrationSlot } from "../RegistrationToast";
import { CommitLinks } from "@/features/commits/CommitLinks";
import { originProviders } from "@/lib/authorship";
import { Select } from "@/components/ui/Select/Select";
import { authorName } from "@/components/ui/Author/model";
import { Author, RecordingTool } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button/Button";
import { RetryAction } from "@/components/ui/RetryAction/RetryAction";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { messages } from "@/constants/messages";
import { LinkPickerDialog } from "@/features/links/components/LinkPickerDialog/LinkPickerDialog";
import { useLinkLimitConfirmation } from "@/features/links/components/LinkLimit/LinkLimit";
import { limitedLinks } from "@/features/links/model/limit";
import { AppError, isStorageFull } from "@/lib/http/app-error";
import { useUnsavedGuard } from "@/features/documents/model/use-unsaved-guard";
import { UnsavedChangesDialog } from "@/features/documents/components/UnsavedChangesDialog/UnsavedChangesDialog";
import { useDiscardCandidate, useSaveCandidate, useRegisterCandidate, useSetReviewState } from "../../hooks/use-inbox";
import { nextCandidateId } from "../../model/navigation";
import { candidateType } from "../../model/probabilities";
import { sameAuthor } from "../../model/submission-author";
import type { CandidateDetail, CandidateLink, DocumentType, InboxSubmission } from "../../model/types";
import { LinkList } from "../LinkList/LinkList";
import { TypeChooser } from "../TypeChooser/TypeChooser";
import styles from "./CandidateEditor.module.scss";

type Picker = { mode: "add" } | { mode: "revision"; index: number } | null;

function describeError(error: unknown) {
  if (isStorageFull(error)) return messages.usage.storageFull;
  if (error instanceof AppError && (error.status === 409 || error.status === 412)) return messages.inbox.conflict;
  if (error instanceof AppError && error.status === 404) return messages.inbox.gone;
  return messages.inbox.networkFailed;
}

const linkKey = (links: CandidateLink[]) => links.map((l) => `${l.targetDocumentId}:${l.targetRevisionId ?? ""}`).join(",");

type Props = { repositoryId: string; submission: InboxSubmission; detail: CandidateDetail;
  switching: boolean;
  pendingDecision: boolean;
  mobileBatch?: { missing: number; disabled: boolean; loading: boolean; confirms: boolean; register: () => void };
  mainClassName?: string;
  heading: (dirty: boolean) => ReactNode;
  rail: (dirty: boolean, busy: boolean) => ReactNode;
};

// 후보 하나를 검토·수정해 등록하는 카드. 유형과 커밋만 저장할 때는 작성 중인 내용과 링크를 유지한다.
export function CandidateEditor({ repositoryId, submission, detail: latest, switching, pendingDecision, heading, rail, mainClassName, mobileBatch }: Props) {
  const { t: msg } = useLocale();
  const router = useRouter();
  const mobile = useMobile();
  const slot = useRegistrationSlot();
  const [snapshot, setSnapshot] = useState<{ title: string; markdown: string } | null>(null);
  const editing = mobile && !!snapshot;
  // 분류 결과는 같은 버전에서 갱신된다. 작성 중인 필드와 저장 기준 버전은 함께 유지한다.
  const [base, setBase] = useState(latest);
  const detail = latest.version === base.version ? latest : base;
  const [title, setTitle] = useState(detail.title);
  const [markdown, setMarkdown] = useState(detail.markdown);
  // 추천을 그대로 등록하면 서버가 유형을 확정한다. 변경한 필드만 저장해 불필요한 수정본을 만들지 않는다.
  const type = candidateType(detail);
  const [links, setLinks] = useState(detail.links);
  const [picker, setPicker] = useState<Picker>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { confirmLimit, limitDialog } = useLinkLimitConfirmation();
  const commitSave = useSaveCandidate(repositoryId);
  const metadataSave = useSaveCandidate(repositoryId);
  const save = useSaveCandidate(repositoryId);
  const register = useRegisterCandidate(repositoryId, submission.candidates.length > 1, saved => {
    setBase(saved);
    setTitle(current => current === title ? saved.title : current);
    setMarkdown(current => current === markdown ? saved.markdown : current);
    setLinks(current => linkKey(current) === linkKey(links) ? saved.links : current);
  });
  const discard = useDiscardCandidate();
  const setReviewState = useSetReviewState();

  const inboxPath = `/repositories/${repositoryId}/inbox`;
  const submissionPath = `${inboxPath}/${submission.submissionId}`;
  const hrefFor = (candidateId: string) => `${submissionPath}?candidate=${candidateId}`;
  // 이미 시작한 요청의 완료 콜백도 최신 전환 상태를 확인한다.
  const switchingRef = useRef(switching);
  useLayoutEffect(() => {
    switchingRef.current = switching;
    return () => { switchingRef.current = true; };
  }, [switching]);
  const index = submission.candidates.findIndex((c) => c.candidateId === detail.candidateId);

  // 열어 본 후보는 서버에도 "검토 중"으로 남긴다(실패해도 화면 사용에는 영향 없음).
  useEffect(() => {
    if (detail.status !== "reviewing") setReviewState.mutate({ candidateId: detail.candidateId, version: detail.version, status: "reviewing" });
    // 후보·버전마다 한 번만 실행한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function goNext() {
    if (switchingRef.current) return;
    const next = nextCandidateId(submission.candidates, detail.candidateId);
    router.replace(next ? hrefFor(next) : inboxPath);
  }

  const linksChanged = linkKey(links) !== linkKey(detail.links);
  function acceptSave(saved: CandidateDetail) {
    setBase(saved);
    // Keep any local link edits, including changes made while the request was pending.
    setLinks(current => linkKey(current) === linkKey(detail.links) ? saved.links : current);
  }
  const dirty = title !== detail.title || markdown !== detail.markdown || linksChanged;
  const conflict = latest.version > base.version && dirty;
  if (latest.version > base.version && !dirty) {
    setBase(latest);
    setTitle(latest.title);
    setMarkdown(latest.markdown);
    setLinks(latest.links);
    if (snapshot) setSnapshot({ title: latest.title, markdown: latest.markdown });
  }
  const busy = metadataSave.isPending || commitSave.isPending || register.isPending || discard.isPending || save.isPending;
  const canSave = title.trim() !== "" && markdown.trim() !== "";
  const canRegister = Boolean(type) && canSave;

  const [skipping, setSkipping] = useState(false);
  const guard = useUnsavedGuard(dirty && !switching);
  const edit = dirty
    ? { ...(type && { type }), ...(title !== detail.title ? { title } : {}), ...(markdown !== detail.markdown ? { markdown } : {}), ...(linksChanged ? { links: limitedLinks(links) } : {}) }
    : null;

  function chooseType(choice: DocumentType) {
    if (conflict || busy || choice === detail.type) return;
    metadataSave.mutate({ candidateId: detail.candidateId, version: detail.version, edit: { type: choice } }, { onSuccess: acceptSave });
  }

  async function handleRegister() {
    if (busy || conflict || !canRegister) return;
    if (!await confirmLimit(links.length, "register")) return;
    register.mutate({ candidateId: detail.candidateId, version: detail.version, edit }, { onSuccess: goNext });
  }

  function leave(version: number) {
    if (switchingRef.current) return;
    if (skipping) {
      setSkipping(false);
      skip(version);
    } else {
      guard.proceed((href) => {
        if (href.startsWith(submissionPath + "?")) router.push(href, { scroll: false });
        else router.push(href);
      }, goNext);
    }
  }

  function skip(version: number) {
    setReviewState.mutate({ candidateId: detail.candidateId, version, status: "waiting" });
    if (index === submission.candidates.length - 1) router.replace(inboxPath);
    else goNext();
  }

  async function saveChanges(leaveAfterSave: boolean) {
    if (busy || conflict || switchingRef.current || !edit || !canSave) return;
    if (!await confirmLimit(links.length) || switchingRef.current) return;
    save.mutate({ candidateId: detail.candidateId, version: detail.version, edit }, {
      onSuccess: (saved) => {
        setBase(saved);
        setTitle(saved.title);
        setMarkdown(saved.markdown);
        setLinks(current => linkKey(current) === linkKey(links) ? saved.links : current);
        setSnapshot(null);
        if (leaveAfterSave) leave(saved.version);
      },
    });
  }

  function pickLink(link: CandidateLink) {
    setLinks((prev) => (picker?.mode === "revision" ? prev.map((l, i) => (i === picker.index ? link : l)) : [...prev.filter((l) => l.targetDocumentId !== link.targetDocumentId), link]));
    setPicker(null);
  }

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!editing || !viewport) return;
    const reposition = () => {
      const inset = Math.max(0, innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty("--keyboard-inset", inset + "px");
    };
    reposition();
    viewport.addEventListener("resize", reposition);
    viewport.addEventListener("scroll", reposition);
    return () => {
      viewport.removeEventListener("resize", reposition);
      viewport.removeEventListener("scroll", reposition);
      document.documentElement.style.removeProperty("--keyboard-inset");
    };
  }, [editing]);

  function beginEditing() {
    if (mobile && !snapshot) {
      save.reset();
      setSnapshot({ title, markdown });
    }
  }

  async function saveText() {
    if (conflict || busy) return;
    const changes = {
      ...(title !== detail.title && { title }),
      ...(markdown !== detail.markdown && { markdown }),
    };
    if (!Object.keys(changes).length) return setSnapshot(null);
    if (!await confirmLimit(detail.links.length)) return;
    save.mutate({ candidateId: detail.candidateId, version: detail.version, edit: changes }, {
      onSuccess: saved => {
        acceptSave(saved);
        setSnapshot(null);
      },
    });
  }

  const fixedTarget = picker?.mode === "revision" ? links[picker.index] : undefined;
  const excluded = new Set([detail.candidateId, ...links.map((l) => l.targetDocumentId)]);

  return (
    <>
    <section className={mainClassName} inert={switching} aria-busy={switching}>
    {heading(dirty && !switching)}
    <div className={styles.card}>
      <div className={styles.meta}>
        <span>{msg("생성 출처")} <Author {...detail} /><RecordingTool {...detail} />
          {detail.lastEditor && !sameAuthor({ ...detail, originProvider: null }, detail.lastEditor) && <> · {msg("최근 수정자")} <Author {...detail.lastEditor} /></>}
          {" · "}{msg("후보")} {index + 1} / {msg("{0}", submission.candidates.length)}</span>
        <Select aria-label={msg("출처 변경")} className={styles.provider} portal
          disabled={busy || conflict || switching} value={detail.originProvider ?? ""}
          options={[{ value: "", label: msg("기록 도구와 동일") },
            ...originProviders.map(value => ({ value, label: authorName(value, msg, detail.source) }))]}
          onChange={value => {
            const originProvider = originProviders.find(provider => provider === value) ?? null;
            if (busy || conflict || originProvider === (detail.originProvider ?? null)) return;
            metadataSave.mutate({ candidateId: detail.candidateId, version: detail.version, edit: { originProvider } }, { onSuccess: acceptSave });
          }} />
        {detail.isRevision && <span>{msg("수정본으로 등록")}</span>}
      </div>
      {conflict && <div role="alert" className={styles.banner}>
        <div className={styles.bannerText}><span>{msg(messages.inbox.conflict)}</span></div>
      </div>}
      {discard.isError && <div role="alert" className={styles.banner}>
        <div className={styles.bannerText}>
          <b>{msg("후보를 삭제하지 못했어요")}</b>
          <span>{msg(describeError(discard.error))}</span>
        </div>
      </div>}
      {register.isError && !conflict && (
        <div role="alert" className={styles.banner}>
          <div className={styles.bannerText}>
            <b>{msg(messages.inbox.registerFailedTitle)}</b>
            <span>{msg(describeError(register.error))}</span>
          </div>
          <RetryAction onClick={handleRegister} busy={busy} />
        </div>
      )}
      <textarea onFocus={beginEditing} readOnly={busy} className={styles.titleInput} aria-label={msg("제목")} rows={1} value={title}
        onChange={(e) => setTitle(e.target.value.replace(/[\r\n]+/g, " "))} />
      <TypeChooser pending={pendingDecision} probabilities={detail.probabilities} suggested={detail.suggestion?.type} value={type} disabled={busy || conflict} onChange={chooseType} />
      {metadataSave.isError && (
        <div className={styles.banner} role="alert">
          <span>{msg(describeError(metadataSave.error))}</span>
          {!dirty && <Button variant="secondary" onClick={() => window.location.reload()}>{msg("다시 불러오기")}</Button>}
        </div>
      )}
      <span className={styles.bodyLabel}>{msg("본문")}</span>
      <textarea onFocus={beginEditing} readOnly={busy} className={styles.body} aria-label={msg("본문")} value={markdown} onChange={(e) => setMarkdown(e.target.value)} />
      <LinkList links={links} onRemove={(i) => setLinks((prev) => prev.filter((_, j) => j !== i))} onEditRevision={(i) => setPicker({ mode: "revision", index: i })} onAdd={() => setPicker({ mode: "add" })} />
      <section aria-label={msg("커밋")}>
        <CommitLinks heading={<h3 className={styles.sectionTitle}>{msg("커밋")}</h3>} repositoryId={repositoryId} context="candidate" commits={detail.commits} disabled={busy || conflict}
          onSave={async (commits) => {
            if (conflict || !await confirmLimit(detail.links.length)) return false;
            const saved = await commitSave.mutateAsync({
              candidateId: detail.candidateId, version: detail.version, edit: { commits },
            });
            acceptSave(saved);
          }} />
      </section>
      {dirty && !editing && <div className={styles.changes}>
        {save.isError && <span role="alert">{msg(describeError(save.error))}</span>}
        <Button variant="secondary" disabled={busy} onClick={() => {
          setTitle(detail.title);
          setMarkdown(detail.markdown);
          setLinks(detail.links);
          save.reset();
        }}>{msg("변경 취소")}</Button>
        <Button disabled={busy || conflict || !canSave} loading={save.isPending} onClick={() => saveChanges(false)}>{msg("후보 저장")}</Button>
      </div>}
      <footer className={styles.footer}>
        <button type="button" className={styles.discard} disabled={busy || conflict} onClick={() => setConfirmDelete(true)}>{msg("후보 삭제")}</button>
        <Button variant="secondary" size="md" disabled={busy} onClick={() => dirty ? setSkipping(true) : skip(detail.version)}>{msg("건너뛰기")}</Button>
        <Button className={styles.desktopRegister} size="md" loading={register.isPending} disabled={!canRegister || busy || conflict} onClick={handleRegister}>{msg("정식 등록")}</Button>
      </footer>
      <div className={styles.mobileRegister} data-registration-bar data-editing={editing}>
        {mobile && <div className={styles.slot} data-registration-slot ref={slot} />}
        {editing && snapshot ? <>
          {save.isError && <span role="alert">{msg(describeError(save.error))}</span>}
          <Button variant="secondary" disabled={busy} onClick={() => {
            setTitle(snapshot.title);
            setMarkdown(snapshot.markdown);
            setSnapshot(null);
            save.reset();
          }}>{msg("변경 취소")}</Button>
          <Button disabled={busy || conflict || !title.trim() || !markdown.trim()} loading={save.isPending} onClick={saveText}>{msg("후보 저장")}</Button>
        </> : <>
        {!!mobileBatch?.missing && <span role="status">{msg("유형을 선택하지 않은 후보가 {0}개 있어요.", mobileBatch.missing)}</span>}
        <Button variant={mobileBatch ? "secondary" : "primary"} loading={register.isPending} disabled={!canRegister || busy || conflict} onClick={handleRegister}>
          {msg(mobileBatch ? "이 후보만 등록" : "정식 등록")}
        </Button>
        {mobileBatch && <Button loading={mobileBatch.loading} disabled={!!mobileBatch.missing || busy || dirty || mobileBatch.disabled}
          aria-haspopup={mobileBatch.confirms ? "dialog" : undefined} onClick={mobileBatch.register}>{msg("{0}개 모두 등록", submission.candidates.length)}</Button>}
        </>}
      </div>
      <LinkPickerDialog open={picker !== null} contextTitle={title} excludeIds={excluded} fixedTarget={fixedTarget} onClose={() => setPicker(null)} onPick={pickLink} />
      {limitDialog}
      <UnsavedChangesDialog
        open={!switching && (skipping || guard.confirming)}
        description={msg("변경 내용을 후보에 저장해요. 정식 등록되지는 않아요.")}
        saveLabel="저장"
        saving={save.isPending}
        canSave={canSave && !busy && !conflict}
        error={conflict ? msg(messages.inbox.conflict) : !canSave ? msg("제목과 본문을 입력해 주세요.") :
          save.isError ? msg(describeError(save.error)) : undefined}
        onContinue={() => { save.reset(); setSkipping(false); guard.clearPending(); }}
        onDiscard={() => {
          setTitle(detail.title);
          setMarkdown(detail.markdown);
          setLinks(detail.links);
          setSnapshot(null);
          save.reset();
          leave(latest.version);
        }}
        onSave={() => saveChanges(true)}
      />
      <ConfirmDialog
        open={confirmDelete}
        danger
        title={msg(messages.inbox.deleteTitle)}
        description={msg(messages.inbox.deleteDescription)}
        confirmLabel={msg("삭제")}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => { setConfirmDelete(false); discard.mutate({ candidateId: detail.candidateId, version: detail.version }, { onSuccess: goNext }); }}
      />
    </div>
    </section>
    {rail(dirty, busy)}
    </>
  );
}
