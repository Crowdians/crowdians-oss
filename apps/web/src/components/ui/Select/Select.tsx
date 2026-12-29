"use client";

import clsx from "clsx";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { clampListLeft, listPosition } from "./list-position";
import styles from "./Select.module.scss";

export type SelectOption = { value: string; label: string; /** 닫힌 버튼과 기본 목록에서 이름 앞에 보일 아이콘. */ icon?: ReactNode; content?: ReactNode; /** 닫힌 상태의 버튼에 보일 짧은 표기. */ shortLabel?: string };

type Props = {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  "aria-label": string;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  listClassName?: string;
  portal?: boolean;
};

// WAI-ARIA 콤보박스(select-only) 패턴. 포커스는 항상 버튼에 두고 aria-activedescendant로 옵션을 가리킨다.
export function Select({ options, value, onChange, placeholder = "", invalid, disabled, className, listClassName, portal, ...rest }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [menu, setMenu] = useState<{ host: HTMLElement | null } | null>(null);
  const open = menu !== null;
  const host = menu?.host;
  const [active, setActive] = useState(0);
  const typeBuffer = useRef<{ text: string; timer: number }>({ text: "", timer: 0 });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const list = listRef.current;
    if (!open || !button || !list) return;
    if (!host) {
      list.style.left = "0px";
      const { left, width } = list.getBoundingClientRect();
      list.style.left = `${clampListLeft(left, width, document.documentElement.clientWidth) - left}px`;
      return;
    }
    const anchor = button.getBoundingClientRect();
    Object.assign(list.style, listPosition(anchor, list.offsetHeight, {
      width: document.documentElement.clientWidth, height: window.innerHeight,
    }));
  }, [host, open, options]);

  // 포털 안의 클릭과 목록 자체의 스크롤은 바깥 동작에서 제외한다.
  useEffect(() => {
    if (!open) return;
    const close = () => setMenu(null);
    const closeOutside = (event: Event) => {
      if (!(event.target instanceof Node)) return;
      if (!buttonRef.current?.contains(event.target) && !listRef.current?.contains(event.target)) close();
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("resize", close);
    if (host) {
      document.addEventListener("scroll", closeOutside, true);
      host.addEventListener("close", close);
    }
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("scroll", closeOutside, true);
      window.removeEventListener("resize", close);
      host?.removeEventListener("close", close);
    };
  }, [open, host]);

  // 활성 옵션이 항상 보이도록 스크롤한다.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function openList(index = Math.max(0, selectedIndex)) {
    setActive(index);
    // 모달이 열려 있으면 body에 붙인 목록은 최상위 레이어 뒤에서 비활성화된다.
    const dialog = buttonRef.current?.closest<HTMLDialogElement>("dialog[open]");
    if (portal) buttonRef.current?.focus({ preventScroll: true });
    setMenu({ host: portal ? dialog ?? document.body : null });
  }

  function choose(index: number) {
    const option = options[index];
    if (option) onChange(option.value);
    setMenu(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.min(last, i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        if (open) { event.preventDefault(); setActive(0); }
        break;
      case "End":
        if (open) { event.preventDefault(); setActive(last); }
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (open) choose(active);
        else openList();
        break;
      case "Escape":
        if (open) { event.preventDefault(); event.stopPropagation(); setMenu(null); }
        break;
      case "Tab":
        setMenu(null);
        break;
      default:
        // 타입어헤드: 숫자·글자를 누르면 그 글자로 시작하는 첫 옵션으로 이동한다(연도처럼 긴 목록용).
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const buffer = (typeBuffer.current.text + event.key).slice(-4);
          window.clearTimeout(typeBuffer.current.timer);
          typeBuffer.current = { text: buffer, timer: window.setTimeout(() => { typeBuffer.current.text = ""; }, 600) };
          const found = options.findIndex((o) => o.label.startsWith(buffer) || (o.shortLabel ?? "").startsWith(buffer));
          if (found >= 0) {
            if (open) setActive(found);
            else openList(found);
          }
        }
    }
  }

  const list = open && (
    <ul ref={listRef} id={listId} role="listbox" className={clsx(styles.list, host && styles.floating, listClassName)}>
      {options.map((option, index) => (
        <li
          key={option.value}
          id={`${id}-opt-${index}`}
          data-index={index}
          role="option"
          aria-selected={option.value === value}
          className={clsx(styles.option, index === active && styles.active, option.value === value && styles.selected)}
          onMouseEnter={() => setActive(index)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => choose(index)}
        >
          {option.content ?? <>{option.icon}<span className={styles.optionLabel}>{option.label}</span></>}
        </li>
      ))}
    </ul>
  );

  return (
    <div className={clsx(styles.root, className)}>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-label={rest["aria-label"]}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        className={clsx(styles.button, invalid && styles.invalid)}
        onClick={() => (open ? setMenu(null) : openList())}
        onKeyDown={handleKeyDown}
      >
        <span className={clsx(styles.value, !selected && styles.placeholder)}>
          {selected?.icon}
          <span>{selected ? (selected.shortLabel ?? selected.label) : placeholder}</span>
        </span>
        <svg className={clsx(styles.arrow, open && styles.arrowOpen)} width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {host ? createPortal(list, host) : list}
    </div>
  );
}
