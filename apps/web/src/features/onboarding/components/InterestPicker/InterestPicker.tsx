"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale } from "@/i18n/LocaleProvider";
import { Chip } from "@/components/ui/Chip/Chip";
import { onboardingApi } from "../../api";
import { interestOptions, SUGGESTED_INTERESTS } from "../../model/options";
import { interestChoices, INTEREST_LIMIT } from "../../model/interests";
import styles from "./InterestPicker.module.scss";

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
};

export function InterestPicker({ value, onChange, disabled }: Props) {
  const { t, locale } = useLocale();
  const id = useId();
  const tags = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [index, setIndex] = useState<number>();
  const suggestions = useQuery({
    queryKey: ["interest-suggestions"],
    queryFn: onboardingApi.getInterestSuggestions,
    placeholderData: SUGGESTED_INTERESTS,
    staleTime: Infinity,
  });
  const full = value.length >= INTEREST_LIMIT;
  const searching = Boolean(draft.trim());
  const { options, tooLong, defaultIndex } = interestChoices(value, suggestions.data ?? SUGGESTED_INTERESTS, draft, locale);
  const active = index !== undefined && index < options.length ? index : defaultIndex;
  const expanded = searching && options.length > 0;
  const label = (tag: string) => interestOptions.label(tag, locale);

  function search(text: string) {
    setDraft(text);
    setIndex(undefined);
  }

  function add(tag: string) {
    if (full || disabled) return;
    onChange([...value, tag]);
    search("");
    if (value.length + 1 < INTEREST_LIMIT) input.current?.focus();
    else requestAnimationFrame(() => tags.current?.lastElementChild?.querySelector("button")?.focus());
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const option = options[active];
      if (expanded && option) add(option.value);
    } else if (event.key === "Escape" && draft) {
      event.preventDefault();
      event.stopPropagation();
      search("");
    } else if (expanded && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const next = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      setIndex(next);
      document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" });
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.heading}>
        <span id={id + "-label"}>{t("관심사 (선택 · 최대 10개)")}</span>
        <span aria-live="polite">{value.length}/{INTEREST_LIMIT}</span>
      </div>
      <div className={styles.box} role="group" aria-labelledby={id + "-label"}>
        {value.length > 0 && (
          <ul ref={tags} className={styles.tags} aria-label={t("선택한 관심사")}>
            {value.map((tag) => (
              <li key={tag}>
                <button type="button" disabled={disabled} aria-label={t("{0} 삭제", label(tag))}
                  onClick={() => {
                    onChange(value.filter((item) => item !== tag));
                    requestAnimationFrame(() => {
                      const target = input.current ?? tags.current?.lastElementChild?.querySelector("button");
                      target?.focus();
                    });
                  }}>
                  <span>{label(tag)}</span><span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {full ? (
          <p className={styles.note}>{t("더 추가하려면 선택한 관심사를 지워 주세요.")}</p>
        ) : (
          <>
            <div className={styles.search}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                <circle cx="7" cy="7" r="5" /><path d="m11 11 4 4" />
              </svg>
              <input ref={input} role="combobox" aria-labelledby={id + "-label"} autoComplete="off"
                aria-expanded={expanded} aria-autocomplete="list" aria-controls={expanded ? id : undefined}
                aria-activedescendant={expanded ? id + "-" + active : undefined}
                disabled={disabled} placeholder={t("관심사를 검색하거나 직접 입력하세요")}
                value={draft} onChange={(event) => search(event.target.value)} onKeyDown={handleKey} />
              {draft && <button type="button" disabled={disabled} aria-label={t("검색어 지우기")}
                onClick={() => { search(""); input.current?.focus(); }}>×</button>}
            </div>
            {!searching ? (
              <div className={styles.recommendations}>
                <span>{t("추천")}</span>
                <div>{options.map(({ value: tag }) => (
                  <Chip key={tag} disabled={disabled} onToggle={() => add(tag)}>{label(tag)}</Chip>
                ))}</div>
              </div>
            ) : expanded ? (
              <ul className={styles.results} id={id} role="listbox" aria-label={t("검색 결과")}>
                {options.map(({ value: tag, custom }, i) => (
                  <li key={tag} role="option" id={id + "-" + i} aria-selected={active === i}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => add(tag)}>
                    {custom && <span aria-hidden="true">＋</span>}
                    <span>{custom ? t("‘{0}’ 직접 추가", tag) : label(tag)}</span>
                    {active === i && <span aria-hidden="true">↵</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.note} aria-live="polite">
                {t(tooLong ? "관심사는 하나에 50자까지 입력할 수 있어요." : "이미 선택한 관심사예요.")}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
