"use client";

import { useDialogBackdrop } from "@/lib/hooks/use-dialog-backdrop";
import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "../Button/Button";
import styles from "./ConfirmDialog.module.scss";

type Props = {
  open: boolean;
  title: string;
  description?: string;
  /** 설명 아래에 더 보여 줄 내용(대상 목록, 오류 등). */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// 네이티브 <dialog>의 showModal()로 focus trap과 ESC 닫기를 위임한다.
export function ConfirmDialog({ open, title, description, children, confirmLabel = "확인", cancelLabel = "취소", danger, pending, confirmDisabled, onConfirm, onCancel }: Props) {
  const { t: msg } = useLocale();
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useDialogBackdrop(onCancel, pending);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog {...backdrop} ref={ref} className={styles.dialog} onCancel={(e) => { e.preventDefault(); if (!pending) onCancel(); }} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>{title}</h2>
      {description && <p className={styles.description}>{description}</p>}
      {children}
      <div className={styles.actions}>
        <Button variant="secondary" disabled={pending} onClick={onCancel}>{msg(cancelLabel)}</Button>
        <Button variant={danger ? "danger" : "primary"} loading={pending} disabled={pending || confirmDisabled} onClick={onConfirm}>{msg(confirmLabel)}</Button>
      </div>
    </dialog>
  );
}
