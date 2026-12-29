import { browserClient } from "@/lib/http/client";
import { useSyncExternalStore } from "react";

export const VISITOR = "crowdians-visitor-v1";
const KEY = "crowdians-analytics-consent-v2";
type Choice = "accepted" | "declined";
let memory: Choice | null = null;

export function readChoice() {
  if (memory) return memory;
  try {
    const value = localStorage.getItem(KEY);
    return value === "accepted" || value === "declined" ? value : null;
  } catch { return memory; }
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(KEY, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(KEY, notify);
  };
}

const PENDING = "crowdians-visit-removal";
let sending = false;

export async function retryVisitRemoval() {
  if (sending) return;
  sending = true;
  try {
    const id = localStorage.getItem(PENDING);
    if (!id) return;
    await browserClient.delete("/analytics", { data: { id } });
    if (localStorage.getItem(PENDING) === id) localStorage.removeItem(PENDING);
  } catch { /* Retry on reconnect, next visit or timer. */ }
  finally { sending = false; }
}

export function removalPending() { return Boolean(localStorage.getItem(PENDING)); }

export function chooseAnalytics(allow: boolean) {
  memory = allow ? "accepted" : "declined";
  try {
    localStorage.setItem(KEY, memory);
    if (!allow) {
      const id = localStorage.getItem(VISITOR);
      if (id) {
        localStorage.setItem(PENDING, id);
        localStorage.removeItem(VISITOR);
        void retryVisitRemoval();
      }
    }
    memory = null;
  }
  catch { /* 저장이 차단된 경우 현재 탭에만 적용한다. */ }
  window.dispatchEvent(new Event(KEY));
}

export function useAnalyticsConsent() {
  return useSyncExternalStore(subscribe, readChoice, () => undefined);
}
