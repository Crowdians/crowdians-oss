"use client";

import { copyText } from "@/lib/copy-text";
import clsx from "clsx";
import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useId, useState } from "react";
import { promptParts } from "./prompt-parts";
import styles from "./CopyBlock.module.scss";

type Line = { text: string; kind: "comment" | "command" };

// 복사 가능한 명령 블록. 클립보드에는 주석을 제외한 명령만 복사한다.
export function CopyBlock({ guide, lines, label, prompt = false, id, onCopy }: { guide?: "ai"; onCopy?: () => void; lines: Line[]; label: string; prompt?: boolean; id?: string }) {
  const { t: msg } = useLocale();
  const labelId = useId();
  const text = lines.filter((l) => l.kind === "command").map((l) => l.text).join("\n");
  const [failed, setFailed] = useState(false);
  const [copiedText, setCopiedText] = useState("");
  const copied = !!copiedText && copiedText === text;
  useEffect(() => {
    if (!copiedText) return;
    const id = setTimeout(() => setCopiedText(""), 1500);
    return () => clearTimeout(id);
  }, [copiedText]);

  async function copy() {
    const success = await copyText(text);
    setFailed(!success);
    setCopiedText(success ? text : "");
    if (success) onCopy?.();
  }

  return (
    <div className={clsx(styles.root, prompt && styles.prompt)} data-guide={guide}>
      {guide && <div className={styles.header}>{msg("AI에게 요청")}</div>}
      <span hidden id={labelId}>{label}</span>
      <pre className={styles.code}>
        {guide ? text.split("\n").map((paragraph, i) => (
          <span key={i} className={styles.command}>
            {promptParts(paragraph).map((part, j) => part.code ? <code key={j}>{part.text.split(/(--[a-z-]+)/).map((word, k) => k % 2 ? <span key={k} className={styles.flag}>{word}</span> : word)}</code> : part.text)}
          </span>
        )) : lines.map((line, i) => (
          <span key={i} className={line.kind === "comment" ? styles.comment : styles.command}>{line.text}</span>
        ))}
      </pre>
      <button type="button" id={id} className={styles.copy} onClick={copy} aria-label={msg("복사")} aria-describedby={labelId}>
        {copied ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
        )}
      </button>
      {!failed && !copied && <span aria-hidden="true" className={styles.tooltip}>{msg("복사")}</span>}
      <span role="status" className={styles.status}>{failed ? msg("복사에 실패했어요. 직접 선택해 복사해 주세요.") : copied ? msg("복사됨") : ""}</span>
    </div>
  );
}
