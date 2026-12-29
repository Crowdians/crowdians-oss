"use client";

import clsx from "clsx";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import styles from "./Popover.module.scss";

type Props = {
  /** 트리거 버튼 안에 들어갈 내용. */
  trigger: ReactNode;
  /** 스크린리더용 이름. */
  label: string;
  triggerClassName?: string;
  menu?: boolean;
  align?: "left" | "right";
  children: (close: () => void) => ReactNode;
};

// 트리거 버튼 + 떠 있는 패널. 바깥 클릭·Esc·포커스 이탈로 닫히고, Esc로 닫으면 트리거로 포커스가 돌아간다.
export function Popover({ trigger, label, triggerClassName, menu = false, align = "right", children }: Props) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const initialFocus = useRef<"first" | "last">("first");

  function navigate(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === " " && (event.target as HTMLElement).matches('[role="menuitem"]')) {
      event.preventDefault();
      (event.target as HTMLElement).click();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const down = event.key === "ArrowDown";
    if (!open) {
      initialFocus.current = down ? "first" : "last";
      setOpen(true);
      return;
    }
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (!items.length) return;
    const index = items.findIndex(item => item === document.activeElement);
    const next = index < 0 ? (down ? 0 : -1) : (index + (down ? 1 : -1)) % items.length;
    items.at(next)?.focus();
  }

  useEffect(() => {
    if (!open) return;
    if (menu) {
      const items = rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
      if (items?.length) items[initialFocus.current === "first" ? 0 : items.length - 1]?.focus();
      initialFocus.current = "first";
    }
    const onPointer = (event: MouseEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (menu) event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open, menu]);

  return (
    <div
      ref={rootRef}
      className={clsx(styles.root, menu && styles.menuRoot)}
      onKeyDown={menu ? navigate : undefined}
      onBlur={(e) => { if (open && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    >
      <button ref={buttonRef} type="button" className={triggerClassName} aria-haspopup={menu ? "menu" : "true"} aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen((v) => !v)}>
        {trigger}
      </button>
      {open && <div id={id} role={menu ? "menu" : "group"} aria-label={label} className={clsx(styles.panel, align === "left" ? styles.left : styles.right)}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
