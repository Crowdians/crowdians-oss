"use client";

import { captureVisit } from "@/features/analytics/visitor";
import { copyText } from "@/lib/copy-text";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./SetupPrompt.module.scss";

function CopyAction({ text, label, reason }: { text: string; label: string; reason?: string }) {
  const { t } = useLocale();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 2400);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    if (!text) return;
    // 같은 결과가 이어져도 표시 시간을 새로 재고 다시 안내한다.
    setStatus("idle");
    const copied = await copyText(text);
    setStatus(copied ? "copied" : "failed");
    if (copied && reason) captureVisit("setup_prompt_copied");
  }

  return (
    <span className={reason ? styles.action : styles.inline} data-label={reason ? label : undefined}
      onKeyDown={event => {
        if (event.key === "Escape") trigger.current?.blur();
      }}>
      <button ref={trigger} type="button" onClick={copy} title={reason ? t("설치 프롬프트 복사") : undefined} aria-disabled={!text} aria-describedby={!text ? id : undefined}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          {status === "copied" ? <path d="m5 12 4 4L19 6" /> : <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>}
        </svg>
        <span aria-live="polite">{status === "copied" ? t("복사됨") : status === "failed" ? t("복사하지 못했어요") : label}</span>
      </button>
      {!text && <span id={id} role="tooltip">{reason}</span>}
    </span>
  );
}

export function SetupPrompt({ prompt }: { prompt: string }) {
  const { t } = useLocale();
  return <CopyAction text={prompt} label={t("AI로 바로 기록 시작하기")} reason={t("CLI 배포와 공개 주소 설정 후 복사할 수 있어요.")} />;
}

export function ServerAddress({ url }: { url: string }) {
  const { t } = useLocale();
  return <CopyAction text={url} label={t("MCP 주소 복사")} />;
}
