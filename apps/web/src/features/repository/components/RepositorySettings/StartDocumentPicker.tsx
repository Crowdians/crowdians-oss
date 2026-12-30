import { useEffect, useId, useRef, useState } from "react";
import { DocTypeIcon } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { useLocale } from "@/i18n/LocaleProvider";
import type { PanelDocument } from "../../model/types";
import styles from "./StartDocumentPicker.module.scss";

type Props = { documents: PanelDocument[]; value: string; disabled: boolean; onChange: (id: string) => void };

export function StartDocumentPicker({ documents, value, disabled, onChange }: Props) {
  const { t } = useLocale();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const open = query !== null;
  const selected = documents.find(doc => doc.documentId === value);
  const keyword = query?.trim().toLowerCase();
  const options = keyword ? documents.filter(doc => doc.title.toLowerCase().includes(keyword))
    : [{ documentId: "", title: t("지정 안 함"), type: null }, ...documents];

  function close() {
    setQuery(null);
    setActive(-1);
  }

  function choose(documentId: string) {
    close();
    if (!disabled && documentId !== value) onChange(documentId);
  }

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);

  return <div ref={root} className={styles.picker}>
    <input type="text" role="combobox" aria-label={t("시작 문서")} disabled={disabled}
      autoComplete="off" aria-autocomplete="list" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-activedescendant={open && options[active] ? id + "-" + active : undefined}
      placeholder={t("문서 제목으로 검색")} value={query ?? selected?.title ?? ""}
      onFocus={() => setQuery("")} onClick={() => setQuery(current => current ?? "")}
      onChange={event => { setQuery(event.target.value); setActive(-1); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" || event.key === "Tab") close();
        if (event.key === "Enter" && open && options[active]) {
          event.preventDefault();
          choose(options[active].documentId);
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setQuery(current => current ?? "");
          if (!options.length) return;
          const next = event.key === "ArrowDown" ? (active + 1) % options.length : active <= 0 ? options.length - 1 : active - 1;
          setActive(next);
          requestAnimationFrame(() => document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" }));
        }
      }} />
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.5" fill="none" />
    </svg>
    {open && <div className={styles.popup} onMouseDown={e => e.preventDefault()}>
      <ul id={id} role="listbox" aria-label={t("시작 문서")}>
        {options.map((doc, index) => <li role="option" id={id + "-" + index} key={doc.documentId}
          aria-selected={value === doc.documentId} data-active={index === active} onClick={() => choose(doc.documentId)}>
          {doc.type && <DocTypeIcon type={doc.type} />}<span>{doc.title}</span>
        </li>)}
      </ul>
      {!options.length && <p role="status">{t("일치하는 문서가 없어요.")}</p>}
    </div>}
  </div>;
}
