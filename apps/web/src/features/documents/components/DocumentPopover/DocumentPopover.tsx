"use client";

import clsx from "clsx";
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Toast } from "@/components/ui/Toast/Toast";
import { useLocale } from "@/i18n/LocaleProvider";
import { PanelButton } from "../PanelButton/PanelButton";
import styles from "./DocumentPopover.module.scss";

type Props = {
  label: string;
  trigger: ReactNode;
  className?: string;
  /** 패널 너비를 버튼에 맞추려면 이 클래스에서 --anchor-width를 쓴다. */
  panelClassName?: string;
  placement?: "bottom-start" | "bottom-end" | "right-start";
  children: (close: () => void) => ReactNode;
};

export function DocumentPopover({ label, trigger, className, panelClassName, placement = "bottom-end", children }: Props) {
  const role = placement === "right-start" ? "menu" : "dialog";
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const el = panel.current!;
    function position() {
      const rect = button.current!.getBoundingClientRect();
      el.style.setProperty("--anchor-width", rect.width + "px");
      const right = placement === "right-start";
      const left = right ? rect.right + 8
        : placement === "bottom-start" ? rect.left : rect.right - el.offsetWidth;
      const top = right ? (rect.top + el.offsetHeight + 8 > innerHeight ? rect.bottom - el.offsetHeight : rect.top) : rect.bottom + el.offsetHeight + 12 > innerHeight
        ? rect.top - el.offsetHeight - 6 : rect.bottom + 6;
      el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, left)) + "px";
      el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, top)) + "px";
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || !el.matches(":popover-open")) return;
      event.preventDefault();
      el.hidePopover();
      button.current?.focus();
    }
    position();
    el.style.visibility = "visible";
    const observer = new ResizeObserver(position);
    observer.observe(el);
    el.querySelector("button")?.focus({ preventScroll: true });
    window.addEventListener("keydown", escape, true);
    window.addEventListener("resize", position);
    document.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", position, true);
    };
  }, [open, placement]);
  return <>
    <button type="button" ref={button} className={className} aria-label={label} title={label}
      aria-haspopup={role} aria-expanded={open} popoverTarget={id}>{trigger}</button>
    <div ref={panel} id={id} role={role} aria-label={label} popover="auto" className={clsx(styles.panel, panelClassName)}
      onBeforeToggle={event => {
        if (event.newState === "open") event.currentTarget.style.visibility = "hidden";
        setOpen(event.newState === "open");
      }}
      onKeyDown={event => {
        if (role !== "menu" || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:enabled')];
        const index = items.findIndex(item => item === document.activeElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
          : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}>
      {open && children(() => document.getElementById(id)?.hidePopover())}
    </div>
  </>;
}

const icons = {
  link: "M10 13a5 5 0 0 0 7 .1l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.1l-4 4a5 5 0 0 0 7 7l2-2",
  copy: "M9 9h12v12H9zM15 6V3H3v12h3",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
};

export function MenuIcon({ name }: { name: keyof typeof icons }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icons[name]} /></svg>;
}

async function copyDocumentLink(documentId: string) {
  try {
    await navigator.clipboard.writeText(location.origin + "/documents/" + documentId);
    return true;
  } catch { return false; }
}

/** 문서 도구 모음에서 메뉴를 거치지 않고 바로 링크를 복사한다. */
export function CopyDocumentLinkButton({ documentId, className }: { documentId: string; className?: string }) {
  const { t } = useLocale();
  const [result, setResult] = useState<{ copied: boolean } | null>(null);
  const close = useCallback(() => setResult(null), []);
  return <>
    <PanelButton className={className} label={t("링크 복사")} tooltipAlign="end" onClick={async () => setResult({ copied: await copyDocumentLink(documentId) })}>
      <MenuIcon name="link" />
    </PanelButton>
    {result && createPortal(<Toast duration={3000} onClose={close}>{t(result.copied ? "링크를 복사했어요" : "링크를 복사하지 못했어요.")}</Toast>, document.body)}
  </>;
}

export function CopyDocumentLink({ documentId }: { documentId: string }) {
  const { t } = useLocale();
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 1600);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    setFeedback(await copyDocumentLink(documentId) ? t("복사했습니다") : t("링크를 복사하지 못했어요."));
  }
  return <>
    <button type="button" role="menuitem" onClick={copy}><MenuIcon name="link" />{t("링크 복사")}</button>
    <div role="status">{feedback}</div>
  </>;
}
