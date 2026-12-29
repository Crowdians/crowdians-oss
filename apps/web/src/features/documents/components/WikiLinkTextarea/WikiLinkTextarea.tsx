"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useDocumentSearch } from "@/features/links/hooks/use-links";
import type { LinkTarget } from "@/features/links/model/types";
import { canReference, documentLinkLimit } from "@/features/links/model/limit";
import { LinkLimitNotice } from "@/features/links/components/LinkLimit/LinkLimit";
import type { LinkedDocument } from "../../model/types";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { caretCoordinates } from "../../model/caret";
import styles from "./WikiLinkTextarea.module.scss";

type Trigger = { start: number; query: string; top: number; left: number };

type Props = {
  value: string;
  links: LinkedDocument[];
  onChange: (value: string) => void;
  /** 자기 자신은 제안하지 않는다. */
  excludeDocumentId: string;
  currentRepositoryName: string;
  /** 제안을 고르면 호출한다. 부모가 링크 목록에 넣는다. */
  onLink: (target: LinkTarget) => void;
  placeholder?: string;
  readOnly?: boolean;
  initialCaret?: number;
};

const POPUP_WIDTH = 340;

// 본문 편집기. "[[" 를 치면 문서 제안이 뜨고 Enter/Tab/클릭으로 [[제목]]과 링크를 넣는다.
export function WikiLinkTextarea({ value, links, onChange, excludeDocumentId, currentRepositoryName, onLink, placeholder, initialCaret, readOnly }: Props) {
  const { t: msg } = useLocale();
  const ref = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(initialCaret ?? null);
  // Esc로 닫은 "[[" 위치. 같은 "[[" 에서는 새로 입력하기 전까지 다시 열지 않는다(keyup의 select 이벤트로 재감지되지 않게).
  const dismissedStart = useRef<number | null>(null);
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [active, setActive] = useState(0);
  const search = useDocumentSearch(useDebouncedValue(trigger?.query ?? "", 150), Boolean(trigger));
  const full = links.length >= documentLinkLimit;
  const suggestions = trigger && !search.isError ? (search.data ?? [])
    .filter(d => d.documentId !== excludeDocumentId && canReference(links, d.documentId)).slice(0, 5) : [];

  // 선택한 제안을 넣은 뒤 캐럿을 [[제목]] 바로 뒤로 옮긴다.
  useEffect(() => {
    const el = ref.current;
    if (el && pendingCaret.current !== null) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
      el.focus();
      pendingCaret.current = null;
    }
  }, [value]);

  function detect(el: HTMLTextAreaElement) {
    const caret = el.selectionStart;
    const before = el.value.slice(0, caret);
    const start = before.lastIndexOf("[[");
    if (start < 0 || before.slice(start).includes("]]") || before.slice(start + 2).includes("\n")) {
      dismissedStart.current = null;
      setTrigger(null);
      return;
    }
    if (dismissedStart.current === start) {
      setTrigger(null);
      return;
    }
    dismissedStart.current = null;
    const coords = caretCoordinates(el, caret);
    setTrigger({ start, query: before.slice(start + 2), top: coords.top + coords.lineHeight + 4, left: Math.max(0, Math.min(coords.left, el.clientWidth - POPUP_WIDTH)) });
    setActive(0);
  }

  function pick(target: LinkTarget) {
    const el = ref.current;
    if (!el || !trigger) return;
    const caret = el.selectionStart;
    const inserted = `[[${target.title}]]`;
    pendingCaret.current = trigger.start + inserted.length;
    onChange(value.slice(0, trigger.start) + inserted + value.slice(caret));
    onLink(target);
    setTrigger(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!trigger) return;
    if (event.key === "Escape") { event.preventDefault(); dismissedStart.current = trigger.start; setTrigger(null); return; }
    if (suggestions.length === 0) return;
    if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => Math.min(suggestions.length - 1, i + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if ((event.key === "Enter" || event.key === "Tab") && !event.nativeEvent.isComposing) { event.preventDefault(); const target = suggestions[active]; if (target) pick(target); }
  }

  return (
    <div className={styles.root}>
      <textarea
        ref={ref}
        readOnly={readOnly}
        className={styles.textarea}
        aria-label={msg("본문")}
        placeholder={placeholder}
        value={value}
        // 입력(붙여넣기·한글 조합 포함)과 캐럿 이동 모두에서 "[[" 를 감지한다.
        onChange={(e) => { onChange(e.target.value); detect(e.target); }}
        onSelect={(e) => detect(e.currentTarget)}
        onKeyDown={handleKeyDown}
        onBlur={() => setTrigger(null)}
      />
      {trigger && search.isError && <div className={styles.popup} style={{ top: trigger.top, left: trigger.left }} role="alert">{msg("검색하지 못했어요")}</div>}
      {trigger && full && !search.isError && suggestions.length === 0 && (
        <div className={styles.popup} style={{ top: trigger.top, left: trigger.left }}><LinkLimitNotice /></div>
      )}
      {trigger && suggestions.length > 0 && (
        <div className={styles.popup} style={{ top: trigger.top, left: trigger.left }} role="listbox" aria-label={msg("링크할 문서")}>
          {suggestions.map((doc, index) => (
            <button key={doc.documentId} type="button" role="option" aria-selected={index === active} className={styles.item} data-active={index === active || undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(doc)}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--color-subtle)" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 5H5.5a3 3 0 0 0 0 6H7M9 5h1.5a3 3 0 0 1 0 6H9M5.5 8h5" /></svg>
              <span className={styles.title}>{doc.title}</span>
              <span className={styles.meta}>{doc.repositoryName === currentRepositoryName ? msg("이 저장소") : doc.repositoryName}  {msg("· 수정본")} {doc.revisionNumber}</span>
            </button>
          ))}
          {full ? <LinkLimitNotice /> : <p className={styles.foot}>{msg("↵ 링크 · 지금 보고 있는 수정본으로 연결돼요")}</p>}
        </div>
      )}
    </div>
  );
}
