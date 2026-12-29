"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button/Button";
import styles from "./UnsavedChangesDialog.module.scss";

type Props = {
  open: boolean;
  /** 완료하면 저장될 수정본 번호. */
  nextRevisionNumber?: number;
  /** 새 문서처럼 수정본 번호가 없을 때 설명·저장 버튼 문구를 직접 정한다. */
  description?: string;
  saveLabel?: string;
  saving: boolean;
  error?: string;
  canSave?: boolean;
  onDiscard: () => void;
  /** 닫기 버튼, 바깥 클릭, Esc로 닫고 편집을 이어 간다. */
  onContinue: () => void;
  onSave: () => void;
};

// 저장하지 않은 변경이 있을 때 나가려 하면 뜨는 확인(시안 나가기 확인). 네이티브 <dialog>로 포커스를 가둔다.
export function UnsavedChangesDialog({ open, nextRevisionNumber, description, saveLabel = "완료하고 나가기", saving, error, canSave = true, onDiscard, onContinue, onSave }: Props) {
  const { t: msg } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="unsaved-title"
      onCancel={(e) => { e.preventDefault(); if (!saving) onContinue(); }}
      onClick={(e) => { if (!saving && e.target === e.currentTarget) onContinue(); }}>
      <div className={styles.content}>
        <header className={styles.head}>
          <h2 id="unsaved-title" className={styles.title}>{msg("저장하지 않은 변경이 있어요")}</h2>
          <button type="button" className={styles.close} aria-label={msg("닫기")} disabled={saving} onClick={onContinue}>×</button>
        </header>
        <p className={styles.description}>{description ?? msg("완료를 누르면 새 수정본(수정본 {0})으로 저장돼요. 지금 나가면 이번에 고친 제목·본문·링크는 사라져요.", nextRevisionNumber)}</p>
        {error && <p role="alert" className={styles.description}>{error}</p>}
        <div className={styles.actions}>
          <button type="button" className={styles.discard} disabled={saving} onClick={onDiscard}>{msg("변경 버리기")}</button>
          <Button size="md" disabled={!canSave} loading={saving} onClick={onSave}>{msg(saveLabel)}</Button>
        </div>
      </div>
    </dialog>
  );
}
