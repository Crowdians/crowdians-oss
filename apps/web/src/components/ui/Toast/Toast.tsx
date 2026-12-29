"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Toast.module.scss";

type Props = { children: ReactNode; action?: ReactNode; onClose: () => void; /** 자동으로 닫히는 시간(ms). */ duration?: number;
  /** 화면 전체가 아니라 메뉴를 뺀 본문 영역의 가운데에 맞춘다. 가장 가까운 position 상위 요소를 기준으로 한다. */ inContent?: boolean };

// 화면 아래 가운데에 잠깐 나타나는 알림(시안 일괄 등록 완료 토스트).
export function Toast({ children, action, onClose, duration = 8000, inContent }: Props) {
  const { t: msg } = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (focused || closing) return;
    const id = setTimeout(() => setClosing(true), duration);
    return () => clearTimeout(id);
  }, [duration, focused, closing]);

  useEffect(() => {
    if (!closing) return;
    // 모션 감소 설정에서는 즉시 닫고, 새 알림으로 교체되면 이전 닫기 요청은 버린다.
    let cancelled = false;
    const transitions = root.current?.getAnimations?.() ?? [];
    void Promise.allSettled(transitions.map(t => t.finished)).then(() => {
      if (!cancelled) onClose();
    });
    return () => { cancelled = true; };
  }, [closing, onClose]);

  const toast = (
    <div ref={root} role="status" inert={closing} className={styles.root} onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}>
      <span className={styles.text}>{children}</span>
      {action}
      <button type="button" className={styles.close} aria-label={msg("알림 닫기")} onClick={() => setClosing(true)}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8" /></svg>
      </button>
    </div>
  );
  return inContent ? <div className={styles.content}>{toast}</div> : toast;
}
