import { useEffect, useRef } from "react";
import { browserClient } from "@/lib/http/client";
import { noticeReady } from "./notice";
import { consumeOrigin, type ScreenEvent, type ScreenFields } from "./activity";
import { useAccountAnalytics } from "./use-account-analytics";

let automatic: { id: string; until: number } | undefined;

export function markCreatedDocument(id: string) {
  automatic = { id, until: Date.now() + 30000 };
}

// The comparison key stays in the tab. Only approved categorical fields leave it.
export function reportScreen(event: ScreenEvent, key: string, fields: ScreenFields = {}) {
  if (event === "document_viewed" && automatic) {
    const skip = automatic.id === key && automatic.until >= Date.now();
    automatic = undefined;
    if (skip) return;
  }
  if (noticeReady) void browserClient.post("/users/me/analytics/activity", { event, ...fields }).catch(() => {});
}

export function useScreenActivity(event: ScreenEvent, key: string, ready: boolean, fields?: ScreenFields) {
  const consented = useAccountAnalytics();
  const last = useRef("");
  useEffect(() => {
    if (!key) last.current = "";
    if (!consented || !ready || !key || last.current === key) return;
    function report() {
      if (document.visibilityState !== "visible" || last.current === key) return;
      last.current = key;
      reportScreen(event, key, event === "document_viewed" ? { ...fields, origin: consumeOrigin(key) } : fields);
    }
    report();
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, [event, key, ready, fields, consented]);
}
