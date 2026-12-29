"use client";

import { useDialogBackdrop } from "@/lib/hooks/use-dialog-backdrop";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { RetryAction } from "@/components/ui/RetryAction/RetryAction";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { GITHUB_LINK_ENABLED } from "@/constants/features";
import { useGithubStatus } from "@/features/connect/hooks/use-connect";
import { useLocale } from "@/i18n/LocaleProvider";
import { formatSubmittedAt } from "@/lib/format/relative-time";
import { messages } from "@/constants/messages";
import { AppError, isStorageFull } from "@/lib/http/app-error";
import { addError, commitLimit, commitUrl, parseCommit, sameCommits, type CommitView } from "./model";
import styles from "./CommitDialog.module.scss";

export type CommitContext = "candidate" | "document" | "editor";
type Props = {
  repositoryId: string;
  commits: CommitView[];
  context: CommitContext;
  onSave: (items: CommitView[]) => void | Promise<void | false>;
  close: () => void;
};

const hints = {
  candidate: "커밋 연결만 후보에 저장해요. 정식 등록되지는 않아요.",
  document: "저장하면 커밋 연결을 반영한 새 수정본이 만들어져요.",
  editor: "저장을 누르면 문서와 함께 저장돼요.",
};
// 한도에 가까워졌을 때만 개수를 보여 준다.
const countFrom = commitLimit - 5;
const firstRecent = 3;
const moreRecent = 10;

const repositoryName = (item: CommitView) => item.githubRepositoryUrl?.replace("https://github.com/", "");

function CommitText({ item, note, date }: { item: CommitView; /** 커밋 정보 대신 보일 안내. */ note?: string; date?: string }) {
  const { t } = useLocale();
  const url = date ? undefined : commitUrl(item);
  const name = repositoryName(item) ?? t("저장소 주소 없음");
  const meta = <>{item.title && <code>{item.shortId}</code>}<span>{[name, date].filter(Boolean).join(" · ")}</span></>;
  return (
    <div className={styles.text} data-removed={note ? true : undefined}>
      <span className={styles.title}>{item.title ?? <code>{item.shortId}</code>}</span>
      {note ? <span className={styles.meta}>{note}</span>
        : url ? <a className={styles.meta} href={url} title={item.commitId} target="_blank" rel="noopener noreferrer">{meta}<span aria-hidden="true">↗</span></a>
        : <span className={styles.meta} title={item.commitId}>{meta}</span>}
    </div>
  );
}

// 커밋을 붙여넣거나 최근 커밋에서 골라 연결하고 해제하는 모달. 저장을 누르기 전에는 원래 연결이 바뀌지 않는다.
export function CommitDialog({ repositoryId, commits, context, onSave, close }: Props) {
  const { t, locale } = useLocale();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const linkedHeading = useRef<HTMLHeadingElement>(null);
  const github = useGithubStatus(repositoryId, GITHUB_LINK_ENABLED);
  // 뺀 커밋도 저장 전까지 제자리에 남겨 되돌릴 수 있게 한다.
  const [items, setItems] = useState(commits);
  const [removed, setRemoved] = useState<string[]>([]);
  const [entry, setEntry] = useState("");
  const [entryError, setEntryError] = useState<string>();
  const [visible, setVisible] = useState(firstRecent);
  const [pending, setPending] = useState(false);
  const backdrop = useDialogBackdrop(close, pending);
  const [failure, setFailure] = useState("");

  const kept = items.filter((item) => !removed.includes(item.commitId));
  const changed = !sameCommits(kept, commits);
  const full = kept.length >= commitLimit;
  const recent = (github.data?.commits ?? []).map(({ commitId, shortId, title, date, repositoryFullName }) => ({
    date, commit: { commitId, shortId, title, githubRepositoryUrl: "https://github.com/" + repositoryFullName },
  }));
  const choices = recent.filter(({ commit }) => !items.some((item) => item.commitId === commit.commitId));

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // 터치 기기에서는 키보드가 목록을 가리지 않도록 입력칸을 바로 열지 않는다.
    if (!window.matchMedia("(pointer: coarse)").matches) input.current?.focus();
    return () => element.close();
  }, []);

  // 누른 버튼이 목록에서 사라져도 키보드 위치를 잃지 않게 한다.
  const focusLinked = () => linkedHeading.current?.focus({ preventScroll: true });

  function link(commit: CommitView) {
    const known = items.some((item) => item.commitId === commit.commitId);
    const next = known ? items.map((item) => item.commitId === commit.commitId ? commit : item) : [...items, commit];
    const nextRemoved = removed.filter((commitId) => commitId !== commit.commitId);
    setItems(next);
    setRemoved(nextRemoved);
    return next.filter((item) => !nextRemoved.includes(item.commitId));
  }

  function addEntry(text: string) {
    const parsed = parseCommit(text);
    const known = [...recent.map(({ commit }) => commit), ...items].find((item) => item.commitId === parsed?.commitId);
    const commit = parsed && { ...parsed, title: known?.title ?? null,
      githubRepositoryUrl: parsed.githubRepositoryUrl ?? known?.githubRepositoryUrl };
    const problem = addError(commit, kept);
    setEntryError(problem);
    setEntry(problem ? text.trim() : "");
    if (commit && !problem) return link(commit);
  }

  function toggle(item: CommitView) {
    if (removed.includes(item.commitId)) return setRemoved(removed.filter((commitId) => commitId !== item.commitId));
    if (commits.some((commit) => commit.commitId === item.commitId)) return setRemoved([...removed, item.commitId]);
    setItems(items.filter((other) => other.commitId !== item.commitId));
    focusLinked();
  }

  function cancel() {
    if (!pending) close();
  }

  async function submit() {
    if (pending || entryError) return;
    const next = entry.trim() ? addEntry(entry) : kept;
    if (!next || sameCommits(next, commits)) return;
    setPending(true);
    setFailure("");
    try {
      if (await onSave(next) === false) {
        setPending(false);
        return;
      }
      close();
    } catch (error) {
      setPending(false);
      setFailure(isStorageFull(error) ? messages.usage.storageFull : error instanceof AppError && [409, 412].includes(error.status)
        ? "다른 변경이 있어요. 새로고침 후 다시 시도해 주세요." : "커밋 연결을 저장하지 못했어요.");
    }
  }

  return (
    <dialog {...backdrop} ref={dialog} aria-labelledby={`${id}-title`} className={styles.dialog} onCancel={(event) => { event.preventDefault(); cancel(); }}>
      <form className={styles.form} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <header className={styles.header}>
          <h2 id={`${id}-title`}>{t("커밋 관리")}</h2>
          <Button size="sm" variant="ghost" aria-label={t("닫기")} disabled={pending} onClick={cancel}>✕</Button>
        </header>
        <div className={styles.body}>
          <div className={styles.entry}>
            <label htmlFor={`${id}-entry`}>{t("커밋 추가")}</label>
            <input ref={input} id={`${id}-entry`} spellCheck={false} autoComplete="off" autoCapitalize="none" enterKeyHint="done"
              placeholder={t("GitHub 커밋 주소나 커밋 ID 붙여넣기")} value={entry} readOnly={pending}
              aria-invalid={!!entryError} aria-describedby={entryError ? `${id}-error` : undefined}
              onChange={(event) => { setEntry(event.target.value); setEntryError(undefined); }}
              onPaste={(event) => {
                // 비어 있거나 전체를 선택한 칸에 붙여넣으면 바로 추가한다.
                const { selectionStart, selectionEnd, value } = event.currentTarget;
                if (pending || selectionStart !== 0 || selectionEnd !== value.length) return;
                event.preventDefault();
                addEntry(event.clipboardData.getData("text"));
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (entry.trim()) addEntry(entry);
              }} />
            {entryError && <p id={`${id}-error`} role="alert">{t(entryError)}</p>}
          </div>
          <section>
            <h3 ref={linkedHeading} tabIndex={-1}>{kept.length >= countFrom ? t("연결한 커밋 {0} / 20", kept.length) : t("연결한 커밋")}</h3>
            {!items.length && <p className={styles.empty}>{t("아직 연결한 커밋이 없어요.")}</p>}
            <ul className={styles.list} aria-live="polite">
              {items.map((item) => {
                const off = removed.includes(item.commitId);
                const name = item.title ?? item.shortId;
                return (
                  <li key={item.commitId}>
                    <CommitText item={item} note={off ? t("저장하면 연결이 해제돼요.") : undefined} />
                    <Button size="sm" variant="ghost" disabled={pending || (off && full)} onClick={() => toggle(item)}
                      aria-label={t(off ? "{0} 커밋 되돌리기" : "{0} 커밋 빼기", name)}>{off ? t("되돌리기") : "✕"}</Button>
                  </li>
                );
              })}
            </ul>
          </section>
          {GITHUB_LINK_ENABLED && <section>
            <h3>{t("최근 커밋")}</h3>
            {github.isPending ? <Skeleton rows={2} />
              : github.isError ? <div className={styles.empty} role="alert">{t("최근 커밋을 불러오지 못했어요.")}<RetryAction busy={github.isFetching} onClick={() => void github.refetch()} /></div>
              : !github.data.repositories.length ? <div className={styles.connect}>
                <p>{t("GitHub를 연결하면 최근 커밋에서 골라 추가할 수 있어요.")}</p>
                {/* 새 탭에서 연결하면 작성 중인 내용이 유지되고, 돌아왔을 때 목록이 갱신된다. */}
                <LinkButton size="sm" variant="secondary" href={`/repositories/${repositoryId}/connect/github`} target="_blank">{t("GitHub 연결")}</LinkButton>
              </div>
              : !choices.length ? <p className={styles.empty}>{t("고를 수 있는 최근 커밋이 없어요.")}</p>
              : <>
                <ul className={styles.list}>
                  {choices.slice(0, visible).map(({ commit, date }) => (
                    <li key={commit.githubRepositoryUrl + commit.commitId}>
                      <CommitText item={commit} date={formatSubmittedAt(date, undefined, locale)} />
                      <Button size="sm" variant="secondary" disabled={pending || full} aria-label={t("{0} 커밋 연결", commit.title)}
                        onClick={() => {
                          link(commit);
                          focusLinked();
                        }}>{locale === "en" ? "Link" : "연결"}</Button>
                    </li>
                  ))}
                </ul>
                {choices.length > visible && <Button className={styles.more} size="sm" variant="ghost" onClick={() => setVisible(visible + moreRecent)}>{t("더 보기")}</Button>}
              </>}
          </section>}
          <p className={styles.hint}>{t(hints[context])}</p>
        </div>
        <footer className={styles.footer}>
          {failure && <p role="alert">{t(failure)}</p>}
          <Button variant="secondary" disabled={pending} onClick={cancel}>{t("취소")}</Button>
          <Button type="submit" loading={pending} disabled={!!entryError || (!changed && !entry.trim())}>
            {t(context === "editor" ? "적용" : "저장")}
          </Button>
        </footer>
      </form>
    </dialog>
  );
}
