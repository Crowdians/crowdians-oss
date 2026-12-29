"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { resolveLocale } from "@/i18n/locale";
import "@/styles/globals.scss";
import { BrandMark } from "./BrandMark";
import styles from "./global-error.module.scss";

const SUPPORT_EMAIL = "support@crowdians.com";

const subscribeLocale = () => () => {};
function browserLocale() {
  try {
    const cookie = document.cookie.match(/(?:^|;\s*)locale=(ko|en)(?:;|$)/)?.[1];
    return resolveLocale(cookie, navigator.language);
  } catch {
    return "ko";
  }
}

function subscribeOnline(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", onStoreChange);
  window.addEventListener("offline", onStoreChange);
  return () => {
    window.removeEventListener("online", onStoreChange);
    window.removeEventListener("offline", onStoreChange);
  };
}

function browserOnline() {
  try {
    return typeof navigator === "undefined" ? true : navigator.onLine;
  } catch {
    return true;
  }
}

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const locale = useSyncExternalStore(subscribeLocale, browserLocale, () => "ko" as const);
  const online = useSyncExternalStore(subscribeOnline, browserOnline, () => true);
  const ko = locale === "ko";

  const [retrying, setRetrying] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [copied, setCopied] = useState(false);
  const retryTimer = useRef<number | null>(null);
  const copyTimer = useRef<number | null>(null);
  const wasOffline = useRef(false);

  const handleRetry = useCallback(() => {
    if (retrying) return;
    setRetrying(true);
    setAttempts((count) => count + 1);
    retryTimer.current = window.setTimeout(() => {
      try {
        reset();
      } finally {
        setRetrying(false);
      }
    }, 280);
  }, [reset, retrying]);

  const handleReload = useCallback(() => {
    window.location.reload();
  }, []);

  const handleBack = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  }, []);

  const handleCopyEmail = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.location.assign(`mailto:${SUPPORT_EMAIL}`);
    }
  }, []);

  // Automatically attempt recovery when the browser returns online.
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      handleRetry();
    }
  }, [online, handleRetry]);

  // Allow developers to press R to retry immediately.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== "r") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      event.preventDefault();
      handleRetry();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRetry]);

  useEffect(() => () => {
    if (retryTimer.current) window.clearTimeout(retryTimer.current);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
  }, []);

  const escalateReload = attempts >= 2;
  const title = !online
    ? (ko ? "인터넷 연결이 잠시 끊겼어요" : "You appear to be offline")
    : escalateReload
      ? (ko ? "화면을 새로 불러오는 편이 빠를 것 같아요" : "A full refresh should clear this up")
      : (ko ? "잠깐 연결이 어긋났어요" : "We hit a brief snag loading this page");

  const description = !online
    ? (ko ? "연결이 돌아오면 자동으로 다시 불러와요. 작업 중인 데이터는 안전하게 보관돼요." : "We’ll reconnect automatically as soon as your network is back.")
    : escalateReload
      ? (ko ? "부분 재시도가 여러 번 실패했어요. 페이지를 새로고침하거나 홈으로 돌아가 이어서 작업해 보세요." : "Partial retries didn’t clear the issue. Reload the page or jump back home to continue.")
      : (ko ? "일시적인 화면 오류예요. 아래 버튼이나 R 키로 바로 다시 불러올 수 있어요." : "This looks temporary. Hit retry below or press R to jump right back in.");

  return (
    <html lang={locale}>
      <body>
        <main className={styles.page}>
          <div className={styles.shell}>
            <a href="/" className={styles.brand} aria-label="Crowdians">
              <BrandMark />
              <span>Crowdians</span>
            </a>

            <div className={retrying ? `${styles.visual} ${styles.retrying}` : styles.visual} aria-hidden="true">
              <svg width="184" height="76" viewBox="0 0 184 76" fill="none">
                <line x1="34" y1="38" x2="76" y2="38" className={styles.brokenLine} strokeWidth="2" />
                <line x1="108" y1="38" x2="150" y2="38" className={styles.brokenLine} strokeWidth="2" />
                <circle cx="24" cy="38" r="14" className={styles.nodeRing} />
                <circle cx="24" cy="38" r="4.5" className={styles.nodeCore} />
                <rect x="78" y="24" width="28" height="28" rx="8" className={styles.nodeRing} />
                <path d="M88 34l8 8m0-8l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                <circle cx="160" cy="38" r="14" className={styles.nodeRing} />
                <circle cx="160" cy="38" r="4.5" className={styles.nodeMuted} />
              </svg>
            </div>

            {!online && (
              <span className={`${styles.status} ${styles.statusOffline}`} role="status">
                <span className={styles.dot} aria-hidden="true" />
                {ko ? "오프라인 · 자동 복구 대기 중" : "Offline · Waiting to reconnect"}
              </span>
            )}

            <div className={styles.heading}>
              <h1>{title}</h1>
              <p>{description}</p>
            </div>

            <div className={styles.actions}>
              {escalateReload ? (
                <>
                  <button type="button" className={styles.primary} onClick={handleReload}>
                    {ko ? "페이지 새로고침" : "Reload page"}
                  </button>
                  <button type="button" className={styles.secondary} onClick={handleRetry} disabled={retrying}>
                    {retrying ? <span className={styles.spinner} aria-hidden="true" /> : null}
                    {retrying ? (ko ? "다시 연결하는 중..." : "Reconnecting...") : (ko ? "다시 시도" : "Try again")}
                  </button>
                </>
              ) : (
                <button type="button" className={styles.primary} onClick={handleRetry} disabled={retrying}>
                  {retrying ? <span className={styles.spinner} aria-hidden="true" /> : null}
                  <span>{retrying ? (ko ? "다시 연결하는 중..." : "Reconnecting...") : (ko ? "다시 시도" : "Try again")}</span>
                  {!retrying && <kbd className={styles.kbd} aria-hidden="true">R</kbd>}
                </button>
              )}
              <button type="button" className={styles.secondary} onClick={handleBack}>
                {ko ? "이전 페이지로" : "Go back"}
              </button>
              <a href="/" className={styles.secondary}>
                {ko ? "홈으로" : "Go home"}
              </a>
            </div>

            <div className={styles.hint}>
              <div className={styles.supportRow}>
                <span>{ko ? "문제가 계속되면 알려주세요:" : "Still stuck? Let us know:"}</span>
                <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
                <button type="button" className={styles.copyButton} onClick={handleCopyEmail}>
                  {copied ? (ko ? "복사됨" : "Copied") : (ko ? "복사" : "Copy")}
                </button>
              </div>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
