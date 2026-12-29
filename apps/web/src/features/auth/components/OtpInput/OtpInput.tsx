"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import clsx from "clsx";
import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { OTP_LENGTH } from "../../model/validation";
import styles from "./OtpInput.module.scss";

type Props = { value: string; onChange: (value: string) => void; invalid?: boolean; disabled?: boolean };

export function OtpInput({ value, onChange, invalid, disabled }: Props) {
  const { t: msg } = useLocale();
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? "");

  function focus(index: number) {
    refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, index))]?.focus();
  }

  function setDigit(index: number, raw: string) {
    const numeric = raw.replace(/\D/g, "");
    // 자동완성·붙여넣기처럼 여러 자리가 한 번에 들어오면 전체 코드로 처리한다.
    if (numeric.length > 1) {
      const code = numeric.slice(0, OTP_LENGTH);
      onChange(code);
      focus(code.length);
      return;
    }
    const digit = numeric;
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join(""));
    if (digit) focus(index + 1);
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace" && !digits[index]) {
      event.preventDefault();
      const next = digits.slice();
      next[index - 1] = "";
      onChange(next.join(""));
      focus(index - 1);
    } else if (event.key === "ArrowLeft") focus(index - 1);
    else if (event.key === "ArrowRight") focus(index + 1);
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    onChange(pasted);
    focus(pasted.length);
  }

  return (
    <div className={styles.root} role="group" aria-label={msg("인증 번호 6자리")}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => { refs.current[index] = el; }}
          className={clsx(styles.box, invalid && styles.invalid)}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          value={digit}
          disabled={disabled}
          aria-label={msg("{0}번째 숫자", index + 1)}
          aria-invalid={invalid || undefined}
          onChange={(e) => setDigit(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}
