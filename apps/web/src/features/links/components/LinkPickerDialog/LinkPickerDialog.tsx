"use client";

import { useDialogBackdrop } from "@/lib/hooks/use-dialog-backdrop";
import { authorLabel } from "@/components/ui/Author/Author";
import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { RetryAction } from "@/components/ui/RetryAction/RetryAction";
import Image from "next/image";
import { DOCUMENT_TYPE_LABEL } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { SearchField } from "@/components/ui/SearchField/SearchField";
import { Select, type SelectOption } from "@/components/ui/Select/Select";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import type { CandidateLink } from "@/features/inbox/model/types";
import { useDocumentSearch, useRevisionOptions } from "../../hooks/use-links";
import type { LinkTarget } from "../../model/types";
import styles from "./LinkPickerDialog.module.scss";

import { formatMonthDay as formatDate } from "@/lib/format/relative-time";

const UNKNOWN_REVISION = "";

type Props = {
  open: boolean;
  /** 대화상자 설명에 쓰는 "링크를 거는 쪽" 문서 제목. */
  contextTitle: string;
  /** 이미 링크했거나 자기 자신이라 고를 수 없는 문서 ID. */
  excludeIds: ReadonlySet<string>;
  /** 주어지면 문서 검색 없이 이 문서의 수정본만 고른다. */
  fixedTarget?: CandidateLink;
  onClose: () => void;
  onPick: (link: CandidateLink) => void;
};

function PickerBody({ contextTitle, excludeIds, fixedTarget, onClose, onPick }: Omit<Props, "open">) {
  const { t: msg, locale: lang } = useLocale();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<LinkTarget | null>(null);
  const [revision, setRevision] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const field = useRef<HTMLDivElement>(null);
  const term = query.trim();
  const debounced = useDebouncedValue(term);
  const showPopup = expanded && !!term && !selected && !fixedTarget;
  const search = useDocumentSearch(debounced, showPopup && term === debounced);
  const target: LinkTarget | null = fixedTarget
    ? { documentId: fixedTarget.targetDocumentId, title: fixedTarget.title ?? "", type: fixedTarget.type ?? "decision", shortId: fixedTarget.shortId, repositoryName: fixedTarget.repositoryName ?? "", revisionId: fixedTarget.targetRevisionId ?? "", revisionNumber: fixedTarget.revisionNumber ?? 0 }
    : selected;
  const revisions = useRevisionOptions(target?.documentId);

  const options: SelectOption[] = [
    ...(revisions.data ?? []).map((r, index) => ({ value: r.revisionId, label: msg("수정본 {0}{1} · {2}", r.number, index === 0 ? msg("(최신)") : "", formatDate(r.registeredAt, lang)) + " · " + authorLabel(r.originProvider ?? r.agent, msg, r.originProvider ? null : r.mcpClient, r.source) })),
    { value: UNKNOWN_REVISION, label: msg("미확인") },
  ];
  // 처음에는 최신 수정본을 고른다(고르지 않았고 수정 모드면 기존 선택을 유지).
  const defaultRevision = fixedTarget?.targetRevisionId ?? revisions.data?.[0]?.revisionId ?? UNKNOWN_REVISION;
  const chosen = revision ?? defaultRevision;
  const loading = term !== debounced || search.isFetching || search.isPending;
  const results = loading || search.isError ? [] :
    (search.data ?? []).filter((r) => !excludeIds.has(r.documentId)).slice(0, 8);
  const index = Math.min(active, results.length - 1);

  function choose(doc: LinkTarget | null) {
    setSelected(doc);
    setRevision(null);
    setExpanded(!doc);
    setActive(0);
    requestAnimationFrame(() => field.current?.querySelector<HTMLElement>("input, button")?.focus());
  }

  function documentInfo(doc: LinkTarget) {
    return (
      <>
        <Image src={`/assets/icons/type-${doc.type}.svg`} alt={msg(DOCUMENT_TYPE_LABEL[doc.type])} width={16} height={16} />
        <span className={styles.resultText}>
          <b>{doc.title}</b>
          <span>{doc.repositoryName}{doc.revisionNumber > 0 && <> · {msg("수정본 {0}", doc.revisionNumber)}</>}</span>
        </span>
      </>
    );
  }

  function confirm() {
    if (!target) return;
    const number = revisions.data?.find((r) => r.revisionId === chosen)?.number ?? null;
    onPick({ targetDocumentId: target.documentId, targetRevisionId: chosen === UNKNOWN_REVISION ? null : chosen, title: target.title, type: target.type, shortId: target.shortId, kind: "registered", revisionNumber: number, repositoryName: target.repositoryName });
  }

  return (
    <>
      <header className={styles.head}>
        <h2 className={styles.title}>{fixedTarget ? msg("수정본 선택") : msg("링크 추가")}</h2>
        <p className={styles.description}>{msg("‘{0}’에서 참고한 문서를 링크해요. 링크한 문서에는 이 문서가 백링크로 보여요.", contextTitle)}</p>
      </header>
      <div className={styles.field} ref={field}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape" && showPopup) {
            event.preventDefault();
            event.stopPropagation();
            field.current?.querySelector("input")?.focus();
            setExpanded(false);
          }
        }}
      >
        <span className={styles.label}>{msg("참고한 문서")}</span>
        {target ? (
          <div className={styles.fixed}>
            {documentInfo(target)}
            {!fixedTarget && <button className={styles.change} type="button" onClick={() => choose(null)}>{msg("변경")}</button>}
          </div>
        ) : (
          <>
            <div className={styles.inputRow}>
              <SearchField wrapperClassName={styles.search} label={msg("문서 검색")} placeholder={msg("제목·짧은 ID로 찾기")}
                role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={showPopup}
                aria-controls={showPopup ? listId : undefined}
                aria-activedescendant={showPopup && index >= 0 ? listId + "-" + index : undefined}
                value={query} onFocus={() => setExpanded(true)} onClick={() => setExpanded(true)}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                  setExpanded(true);
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                  if (event.key === "Enter" && showPopup) {
                    event.preventDefault();
                    const highlighted = results[index];
                    if (highlighted) choose(highlighted);
                  }
                  if (!term || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
                  event.preventDefault();
                  setExpanded(true);
                  const down = event.key === "ArrowDown";
                  const count = results.length;
                  if (!count) return;
                  const next = showPopup ? (index + (down ? 1 : -1) + count) % count : down ? 0 : count - 1;
                  setActive(next);
                  requestAnimationFrame(() => document.getElementById(listId + "-" + next)?.scrollIntoView({ block: "nearest" }));
                }}
              />
              {query && <button className={styles.clear} type="button" aria-label={msg("검색어 지우기")}
                onClick={() => { setQuery(""); setActive(0); field.current?.querySelector("input")?.focus(); }}>×</button>}
            </div>
            {showPopup && (
              <div className={styles.popup}>
                <ul className={styles.results} id={listId} role="listbox" aria-label={msg("검색 결과")} aria-busy={loading}>
                  {results.map((doc, i) => (
                    <li key={doc.documentId} id={listId + "-" + i} className={styles.result} role="option"
                      aria-selected={index === i} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(doc)}>
                      {documentInfo(doc)}
                    </li>
                  ))}
                </ul>
                {loading ? <p role="status" className={styles.none}>{msg("찾는 중이에요")}</p> : search.isError ? (
                  <div role="alert" className={styles.searchError}>
                    {msg("검색하지 못했어요")}
                    <RetryAction onClick={() => {
                      field.current?.querySelector("input")?.focus();
                      void search.refetch();
                    }} />
                  </div>
                ) : !results.length && <p role="status" className={styles.none}>{msg("맞는 문서가 없어요")}</p>}
              </div>
            )}
          </>
        )}
      </div>
      <div className={styles.field}>
        <span className={styles.label}>{msg("참고한 수정본")}</span>
        {revisions.isError ? (
          <div className={styles.revisionError} role="alert">
            <span>{msg("수정본을 불러오지 못했어요")}</span>
            <RetryAction onClick={() => revisions.refetch()} busy={revisions.isFetching} />
          </div>
        ) : (
          <>
            <Select className={styles.select} options={target && !revisions.isPending ? options : []} placeholder={target ? msg("불러오는 중") : msg("문서를 먼저 선택하세요")} value={chosen} onChange={setRevision} aria-label={msg("참고한 수정본")} disabled={!target || revisions.isPending} />
            <p className={styles.help}>{msg("실제로 읽은 수정본을 골라요. 알 수 없으면 ‘미확인’으로 둬요.")}</p>
          </>
        )}
      </div>
      <footer className={styles.foot}>
        <Button variant="secondary" size="md" onClick={onClose}>{msg("취소")}</Button>
        <Button size="md" disabled={!target || revisions.isPending || revisions.isError} onClick={confirm}>{fixedTarget ? msg("적용") : msg("링크 추가")}</Button>
      </footer>
    </>
  );
}

// 네이티브 <dialog>(showModal)로 포커스 가두기와 Esc 닫기를 맡긴다.
export function LinkPickerDialog({ open, onClose, ...rest }: Props) {
  const { t: msg } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useDialogBackdrop(onClose);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog {...backdrop} ref={ref} className={styles.dialog} aria-label={msg("링크 추가")} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open && <PickerBody {...rest} onClose={onClose} />}
    </dialog>
  );
}
