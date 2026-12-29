"use client";

import { useId, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import type { AccountChoice } from "./api";
import { contact, noticeReady, retentionMonths } from "./notice";
import styles from "./ConsentItems.module.scss";

/** visit는 비회원 방문, account는 로그인한 계정의 이용 통계다. */
export type ConsentScope = "visit" | "account";

function notice(scope: ConsentScope, ko: boolean) {
  const visit = scope === "visit";
  const items = ko
    ? visit ? "방문·복사 시각, 유입 유형(무료 도구와 언어판 포함), 임의 ID" : "임의 ID, 기능 사용 횟수·시각·경로, 로그인 방식, 웹·CLI·MCP와 AI 도구 종류, 문서 최초 등록과 수정본 저장·등록 후 경과 기간 구간, 등록 건수, 보유 문서 수·수정본 순서 구간, 예정 요금제 조회·설문 선택·알림 신청 상태와 취소 여부. 이메일 주소와 기록 내용은 제외해요."
    : visit ? "Visit and copy times, referral category (including the free tool and its language edition), random ID" : "Random ID, feature counts, times and paths, sign-in method, channel and AI tool, age ranges for documents and revisions, registration counts, revision depth and document count ranges, plan views, survey choices, notice status and cancellations. Excludes email addresses and record content.";
  const period = ko ? `${retentionMonths}개월` : `${retentionMonths} months`;
  const policy = <a href="/privacy" target="_blank" rel="noopener noreferrer">{ko ? "개인정보처리방침" : "Privacy Policy"}</a>;
  const refusal = ko
    ? <>거부해도 모든 기능을 쓸 수 있어요.<br />{visit ? policy : "환경설정"}에서 철회할 수 있어요.</>
    : <>Declining does not affect access.<br />Withdraw in {visit ? <>the {policy}</> : "Settings"}.</>;
  return ko ? {
    collection: { title: `${visit ? "방문" : "이용"} 통계 수집·이용 (선택)`, rows: [
      ["목적", "서비스 개선"], ["항목", items], ["보관 기간", period], ["거부·철회", refusal],
    ] },
    transfer: { title: "국외 이전 (선택)", rows: [
      ["받는 곳", `PostHog, Inc. (${contact})`], ["국가", "미국"], ["항목", items], ["목적", "이용 통계 분석과 서비스 개선"],
      ["시기·방법", "이용할 때마다 암호화해 전송"], ["보관 기간", period], ["거부·철회", refusal],
    ] },
  } as const : {
    collection: { title: `Collect and use ${visit ? "visit" : "usage"} statistics (optional)`, rows: [
      ["Purpose", "Improve the service"], ["Data", items], ["Kept for", period], ["Refusal", refusal],
    ] },
    transfer: { title: "Transfer abroad (optional)", rows: [
      ["Recipient", `PostHog, Inc. (${contact})`], ["Country", "United States"], ["Data", items], ["Purpose", "Analyze usage and improve the service"],
      ["Timing", "Encrypted, each time you use the service"], ["Kept for", period], ["Refusal", refusal],
    ] },
  } as const;
}

type Props = { scope: ConsentScope; value: AccountChoice; disabled?: boolean; onChange: (choice: AccountChoice, changed: keyof AccountChoice) => void };

// 수집·이용과 국외 이전은 각각 동의를 받는다. 알릴 내용은 항목별로 펼쳐 본다.
export function ConsentItems({ scope, value, disabled, onChange }: Props) {
  const ko = useLocale().locale === "ko";
  const id = useId();
  const [opened, setOpened] = useState({ collection: false, transfer: false });
  const copy = notice(scope, ko);
  return <>{(["collection", "transfer"] as const).map(key => {
    const { title, rows } = copy[key];
    const open = opened[key];
    return <div key={key}>
      <div className={styles.row}>
        <label><input type="checkbox" checked={value[key]} disabled={disabled || (!noticeReady && !value[key])}
          onChange={e => onChange({ ...value, [key]: e.target.checked }, key)} />{title}</label>
        <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={`${id}-${key}`}
          aria-label={ko ? `${title} 내용` : `${title} details`} onClick={() => setOpened(prev => ({ ...prev, [key]: !prev[key] }))}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m4 6 4 4 4-4" /></svg>
        </button>
      </div>
      <dl id={`${id}-${key}`} className={styles.details} hidden={!open}>
        {rows.map(([term, detail]) => <div key={term}><dt>{term}</dt><dd>{detail}</dd></div>)}
      </dl>
    </div>;
  })}</>;
}

export function ConsentNote() {
  const ko = useLocale().locale === "ko";
  return <p className={styles.note}>
    {ko ? "두 항목에 모두 동의해야 통계를 수집해요." : "We collect statistics only if you agree to both."}<br />
    {ko ? "거부해도 모든 기능을 쓸 수 있어요." : "Declining does not affect access."}
  </p>;
}
