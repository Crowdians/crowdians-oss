"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button/Button";
import { chooseAnalytics, retryVisitRemoval, useAnalyticsConsent } from "./consent";
import { captureVisit, confirmGuest, guestPage, hasSession, isGuide } from "./visitor";
import { noticeReady } from "./notice";
import { declined, type AccountChoice } from "./api";
import { ConsentItems, ConsentNote } from "./ConsentItems";
import { ConsentPrompt } from "./ConsentPrompt";
import styles from "./AccountConsent.module.scss";

export function AnalyticsConsent() {
  const pathname = usePathname();
  const choice = useAnalyticsConsent();
  const last = useRef("");
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    void retryVisitRemoval();
    const timer = window.setInterval(retryVisitRemoval, 60000);
    window.addEventListener("online", retryVisitRemoval);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", retryVisitRemoval);
    };
  }, []);
  useEffect(() => {
    if (!noticeReady || !guestPage(pathname) || choice === undefined || choice === "declined") return;
    let active = true;
    void confirmGuest().then(confirmed => { if (active) setGuest(confirmed); });
    return () => { active = false; };
  }, [choice, pathname]);
  useEffect(() => {
    if (choice !== "accepted") { last.current = ""; return; }
    if (!guest || hasSession() || pathname === last.current || !guestPage(pathname)) return;
    last.current = pathname;
    captureVisit(isGuide(pathname) ? "guide_viewed" : "landing_viewed");
  }, [choice, pathname, guest]);

  if (!noticeReady || !guest || choice !== null || !guestPage(pathname) || hasSession()) return null;
  return <ConsentPrompt scope="visit" onSave={({ collection, transfer }) => chooseAnalytics(collection && transfer)} />;
}

export function WithdrawVisitConsent() {
  const choice = useAnalyticsConsent();
  const ko = useLocale().locale === "ko";
  if (choice !== "accepted") return null;
  return <Button type="button" variant="secondary" onClick={() => chooseAnalytics(false)}>
    {ko ? "이 브라우저의 방문 분석 동의 철회" : "Withdraw visit analytics consent on this browser"}
  </Button>;
}

export function BrowserOptions() {
  const ko = useLocale().locale === "ko";
  const accepted = useAnalyticsConsent();
  const [choice, setChoice] = useState(declined);
  if (!noticeReady || accepted === undefined) return null;
  const on = accepted === "accepted";
  // 두 항목에 모두 동의한 때만 저장하고, 하나라도 해제하면 전체를 철회한다.
  function change(next: AccountChoice) {
    const allow = next.collection && next.transfer;
    if (allow || on) { chooseAnalytics(allow); setChoice(declined); }
    else setChoice(next);
  }
  return <fieldset className={styles.fields}>
    <legend>{ko ? "이 브라우저의 비회원 방문 통계" : "Guest visit statistics on this browser"}</legend>
    <ConsentItems scope="visit" value={on ? { collection: true, transfer: true } : choice} onChange={change} />
    <ConsentNote />
  </fieldset>;
}
