"use client";

import { useCallback, useSyncExternalStore } from "react";
import styles from "./NotFoundActions.module.scss";

const subscribe = () => () => {};
function currentPathname() {
  try {
    // Show only pathname (never query strings or fragments) to avoid surfacing tokens.
    const pathname = window.location.pathname;
    return pathname && pathname !== "/" ? pathname : "";
  } catch {
    return "";
  }
}

export function NotFoundActions({ locale }: { locale: "ko" | "en" }) {
  const ko = locale === "ko";
  const pathname = useSyncExternalStore(subscribe, currentPathname, () => "");

  const handleBack = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  }, []);

  return (
    <div className={styles.wrap}>
      {pathname && (
        <code className={styles.path} title={pathname}>
          {pathname}
        </code>
      )}
      <div className={styles.actions}>
        <a href="/" className={styles.primary}>
          {ko ? "홈으로 돌아가기" : "Back to home"}
        </a>
        <button type="button" className={styles.secondary} onClick={handleBack}>
          {ko ? "이전 페이지로" : "Go back"}
        </button>
      </div>
    </div>
  );
}
