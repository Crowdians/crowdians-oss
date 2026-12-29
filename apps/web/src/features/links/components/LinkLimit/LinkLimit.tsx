"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog/ConfirmDialog";
import { useLocale } from "@/i18n/LocaleProvider";
import { documentLinkLimit } from "../../model/limit";
import styles from "./LinkLimit.module.scss";

export function LinkLimitNotice() {
  const { t } = useLocale();
  return <p role="status" className={styles.notice}>
    {t("문서에는 링크를 최대 {0}개까지 연결할 수 있어요. 새 링크를 추가하려면 기존 링크를 삭제해 주세요.", documentLinkLimit)}
  </p>;
}

type Action = "save" | "duplicate" | "register";
const labels = {
  save: "{0}개만 유지하고 저장",
  duplicate: "{0}개만 유지하고 복제",
  register: "{0}개만 유지하고 등록",
};

export function useLinkLimitConfirmation() {
  const { t } = useLocale();
  const [prompt, setPrompt] = useState<{ count: number; action: Action } | null>(null);
  const pending = useRef<((accepted: boolean) => void) | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pending.current?.(false);
      pending.current = null;
    };
  }, []);

  function confirmLimit(count: number, action: Action = "save") {
    if (count <= documentLinkLimit) return true;
    if (!mounted.current || pending.current) return false;
    return new Promise<boolean>(resolve => {
      pending.current = resolve;
      setPrompt({ count, action });
    });
  }

  function finish(accepted: boolean) {
    pending.current?.(accepted);
    pending.current = null;
    setPrompt(null);
  }

  const limitDialog = prompt && createPortal(<ConfirmDialog open
    title={t("링크가 저장 한도를 초과했어요")}
    description={prompt.action === "register"
      ? t("링크 {0}개 중 연결 가능한 문서부터 순서대로 최대 {1}개를 등록해요. 나머지 링크는 저장되지 않아요.", prompt.count, documentLinkLimit)
      : t("링크 {0}개 중 연결 가능한 문서부터 순서대로 최대 {1}개를 유지해요. 원본과 이전 수정 이력은 그대로 남아요.", prompt.count, documentLinkLimit)}
    confirmLabel={t(labels[prompt.action], documentLinkLimit)}
    onCancel={() => finish(false)} onConfirm={() => finish(true)} />, document.body);

  return { confirmLimit, limitDialog };
}
