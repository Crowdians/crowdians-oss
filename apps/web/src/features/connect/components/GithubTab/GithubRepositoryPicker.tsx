"use client";

import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./GithubRepositoryPicker.module.scss";

type Props = { repositories: string[]; value: string; onChange: (fullName: string) => void; disabled?: boolean };

// GitHub 저장소를 이름 일부로 찾아 하나 고른다. 이름이 모두 "소유자/"로 시작하므로 저장소 이름을 먼저 보여 준다.
export function GithubRepositoryPicker({ repositories, value, onChange, disabled }: Props) {
  const { t } = useLocale();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const filtered = repositories.filter(name => name.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return;
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    setQuery("");
    setActive(Math.max(0, repositories.indexOf(value)));
    setOpen(true);
  }

  function close(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }

  function choose(fullName: string) {
    onChange(fullName);
    close(true);
  }

  return (
    <div ref={root} className={styles.root} onBlur={event => {
      if (open && !root.current?.contains(event.relatedTarget)) close(false);
    }}>
      <button ref={trigger} type="button" className={styles.trigger} disabled={disabled} aria-haspopup="dialog" aria-expanded={open}
        aria-label={value ? t("GitHub 저장소 선택") + " · " + value : t("GitHub 저장소 선택")}
        onClick={() => open ? close(false) : show()}
        onKeyDown={event => {
          if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          show();
        }}>
        <span className={clsx(!value && styles.placeholder)}>{value || t("저장소 선택")}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className={styles.popup} role="dialog" aria-label={t("GitHub 저장소 선택")}>
          <div className={styles.search}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true">
              <circle cx="7.5" cy="7.5" r="5" /><path d="M11.5 11.5L14 14" />
            </svg>
            <input autoFocus role="combobox" aria-expanded="true" aria-controls={id + "-list"} aria-autocomplete="list" autoComplete="off"
              aria-label={t("저장소 이름 검색")} placeholder={t("저장소 이름 검색")}
              aria-activedescendant={filtered[active] ? id + "-" + active : undefined}
              value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  close(true);
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  if (filtered[active]) choose(filtered[active]);
                } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && filtered.length) {
                  event.preventDefault();
                  setActive((active + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) % filtered.length);
                }
              }} />
          </div>
          <ul ref={list} id={id + "-list"} role="listbox" aria-label={t("GitHub 저장소 선택")} className={styles.list}>
            {filtered.map((fullName, index) => {
              const [owner, name] = fullName.split("/", 2);
              return (
                <li key={fullName} id={id + "-" + index} role="option" aria-selected={fullName === value} data-active={index === active || undefined}
                  onMouseEnter={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(fullName)}>
                  <span>{name ?? owner}</span>
                  {name && <span className={styles.owner}>{owner}</span>}
                </li>
              );
            })}
          </ul>
          {!filtered.length && <p role="status" className={styles.empty}>{t("일치하는 저장소가 없어요.")}</p>}
        </div>
      )}
    </div>
  );
}
