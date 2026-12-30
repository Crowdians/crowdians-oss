import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./RepositoryAccess.module.scss";

type Props = {
  options: { value: string; label: string }[];
  ids: string[];
  limited: boolean;
  hideLegend?: boolean;
  editing?: boolean;
  onLimit: (limited: boolean) => void;
  onChange: (ids: string[]) => void;
  disabled: boolean;
  /** 꼭 포함해야 하는 저장소. 빠져 있어도 자동으로 넣지 않고 사용자가 추가하게 한다. */
  required?: { value: string; label: string };
};

export function RepositoryAccess({ options, ids, limited, onLimit, onChange, disabled, required, hideLegend, editing }: Props) {
  const { t } = useLocale();
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  // 고르기 전부터 오류로 보이지 않도록, 목록을 열었다가 고르지 않고 닫은 뒤에만 알린다.
  const [visited, setVisited] = useState(false);
  const filtered = options.filter(o => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const names = options.filter(o => ids.includes(o.value)).map(o => o.label).join(", ");
  const missing = required && !ids.includes(required.value) ? required : undefined;
  const error = missing ? t("‘{0}’ 저장소를 포함해야 승인할 수 있어요.", missing.label)
    : visited && !open && !ids.length ? t("저장소를 한 개 이상 골라 주세요.") : undefined;
  const close = () => {
    if (open) setVisited(true);
    setOpen(false);
    setQuery("");
    setActive(-1);
  };
  // iOS Safari fires blur with relatedTarget=null on touch taps before click.
  // Close only on outside pointerdown or focus moving outside the field.
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      const target = event.target as Node | null;
      if (target && !field.current?.contains(target)) close();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);
  function toggle(value: string) {
    if (!disabled) onChange(ids.includes(value) ? ids.filter(v => v !== value) : [...ids, value]);
  }
  return (
    <fieldset disabled={disabled} className={styles.access} data-editing={editing} aria-label={hideLegend ? t("접근 범위") : undefined}>
      {!hideLegend && <legend>{t("접근 범위")}</legend>}
      <div className={styles.box}>
        <label>
          <input type="radio" name={id} checked={!limited} onChange={() => onLimit(false)} />
          <span>{t("모든 저장소")}{!editing && <small>{t(!limited ? "앞으로 만들 비공개 저장소를 포함해 내가 소유한 모든 저장소에 접근할 수 있어요." : "내가 소유한 저장소와 앞으로 만들 저장소를 포함해요.")}</small>}</span>
        </label>
        <label>
          <input type="radio" name={id} checked={limited} disabled={!options.length} onChange={() => { setVisited(false); onLimit(true); }} />
          {t("선택한 저장소만")}
        </label>
        {!editing && !options.length && !limited && <small>{t("저장소 없이 연결할 수 있어요. 웹에서 만들거나 생성 권한을 허용해 연결한 도구에서 만들 수 있어요.")}</small>}
        {limited && <div className={styles.picker}>
          <div ref={field} className={styles.field}>
            <div className={styles.search}>
              <input
                id={id} role="combobox" aria-label={t("저장소 선택")} aria-controls={id + "-list"}
                aria-expanded={open} aria-autocomplete="list" autoComplete="off"
                aria-activedescendant={open && filtered[active] ? id + "-" + active : undefined}
                aria-invalid={!!error} aria-describedby={id + "-help"}
                placeholder={open ? t("저장소 검색") : names || t("저장소 선택")} data-selected={ids.length > 0}
                value={query}
                onClick={() => setOpen(true)}
                onChange={e => {
                  setQuery(e.target.value);
                  setOpen(true);
                  setActive(-1);
                }}
                onKeyDown={e => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Escape" && open) {
                    e.preventDefault();
                    e.stopPropagation();
                    close();
                  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setOpen(true);
                    if (!filtered.length) return;
                    const next = e.key === "ArrowDown" ? (active + 1) % filtered.length :
                      active <= 0 ? filtered.length - 1 : active - 1;
                    setActive(next);
                    requestAnimationFrame(() => list.current?.children[next]?.scrollIntoView({ block: "nearest" }));
                  } else if (e.key === "Enter" || (e.key === " " && (!open || active >= 0))) {
                    e.preventDefault();
                    if (open && filtered[active]) toggle(filtered[active].value);
                    else setOpen(true);
                  }
                }}
              />
              <span role="status">{open && ids.length > 0 && t("{0}개 선택", ids.length)}</span>
              <button type="button" tabIndex={-1} aria-label={t("저장소 선택")} aria-expanded={open}
                onMouseDown={e => e.preventDefault()} onClick={() => {
                  if (open) close();
                  else {
                    document.getElementById(id)?.focus();
                    setOpen(true);
                  }
                }}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.5" fill="none" />
                </svg>
              </button>
            </div>
            <div hidden={!open} tabIndex={-1} className={styles.popup}
              onMouseDown={e => e.preventDefault()}>
              <ul id={id + "-list"} ref={list} role="listbox" aria-label={t("저장소 선택")} aria-multiselectable="true">
                {filtered.map(({ value, label }, index) => (
                  <li key={value} id={id + "-" + index} role="option" tabIndex={-1} aria-selected={ids.includes(value)}
                    data-active={index === active} onClick={() => toggle(value)}>
                    <span aria-hidden="true">{ids.includes(value) && "✓"}</span>{label}
                  </li>
                ))}
              </ul>
              {!filtered.length && <p role="status">{t("일치하는 저장소가 없어요.")}</p>}
            </div>
          </div>
          <div className={styles.help} data-invalid={!!error}>
            <small id={id + "-help"}>{error ?? (ids.length ? t("저장소 {0}개를 골랐어요.", ids.length) : t(editing ? "저장소를 한 개 이상 골라 주세요." : "승인하려면 저장소를 한 개 이상 골라 주세요."))}</small>
            {missing && <button type="button" onClick={() => toggle(missing.value)}>{t("저장소 추가")}</button>}
          </div>
        </div>}
      </div>
    </fieldset>
  );
}
