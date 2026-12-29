"use client";

import { useDialogBackdrop } from "@/lib/hooks/use-dialog-backdrop";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button/Button";
import { Checkmark } from "@/components/ui/Checkmark/Checkmark";
import { Input } from "@/components/ui/Input/Input";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import type { Feedback, PlanOrigin } from "@/features/analytics/activity";
import { useScreenActivity } from "@/features/analytics/screen";
import { useAccountAnalytics } from "@/features/analytics/use-account-analytics";
import { useSession } from "@/features/session/SessionProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import { plansApi, type LaunchChoice } from "./api";
import styles from "./PlanPreview.module.scss";

type Props = { origin: PlanOrigin };
const empty: LaunchChoice = { email: "", collection: false, launch_email: false };

export function PlanPreview({ origin }: Props) {
  const ko = useLocale().locale === "ko";
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={styles.trigger} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {ko ? "요금제 미리보기" : "Preview plans"}
    </button>
    {open && <PlanDialog origin={origin} close={() => setOpen(false)} />}
  </>;
}

function PlanDialog({ origin, close }: Props & { close: () => void }) {
  const title = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const backdrop = useDialogBackdrop(close, busy);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog {...backdrop} ref={ref} className={styles.dialog} aria-labelledby={title}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) close(); }}>
      <PlanContent origin={origin} title={title} close={close} onBusyChange={setBusy} />
    </dialog>
  );
}

export function PlanContent({ origin, title, close, onBusyChange }: Props & {
  title?: string;
  close?: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { id } = useSession();
  const { locale, t } = useLocale();
  const ko = locale === "ko";
  const [view, setView] = useState<"plans" | "notice">("plans");
  const ref = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const key = [id, "plan-notice"];
  const query = useQuery({ queryKey: key, queryFn: plansApi.read, gcTime: 0, retry: false, networkMode: "always" });
  const [choice, setChoice] = useState(empty);
  const subscribed = query.data?.masked_email;
  const inNotice = view === "notice" && !subscribed;
  const [answer, setAnswer] = useState<Feedback | "">("");
  const submit = useMutation({
    mutationFn: (value: Feedback) => plansApi.feedback(origin, value), retry: false, networkMode: "always",
  });
  const statusRef = useRef<HTMLParagraphElement>(null);
  const restoreRequestFocus = useRef(false);
  const analytics = useAccountAnalytics();
  useScreenActivity("plan_viewed", origin, query.isSuccess, {
    origin, notice_state: subscribed ? "subscribed" : "available",
  });
  const save = useMutation({
    retry: false, gcTime: 0, networkMode: "always",
    mutationFn: async () => {
      try {
        return await (subscribed ? plansApi.cancel(origin) : plansApi.request(origin, choice));
      } catch (error) {
        const current = await query.refetch();
        if (!subscribed && current.isSuccess && current.data.masked_email) return current.data;
        throw error;
      }
    },
    onSuccess: data => {
      setChoice(empty);
      client.setQueryData(key, data);
      setView("plans");
    },
  });

  useEffect(() => {
    if (view === "plans" && save.isSuccess) statusRef.current?.focus();
  }, [view, save.isSuccess]);

  useEffect(() => {
    if (view === "plans" && restoreRequestFocus.current && !query.isFetching) {
      restoreRequestFocus.current = false;
      ref.current?.querySelector<HTMLButtonElement>("[data-request-notice]")?.focus();
    }
  }, [view, query.isFetching]);

  function switchView(next: "plans" | "notice") {
    restoreRequestFocus.current = next === "plans";
    save.reset();
    setView(next);
  }

  const disabled = save.isPending || query.isFetching;
  const busy = save.isPending || submit.isPending;
  useLayoutEffect(() => {
    onBusyChange(busy);
    return () => onBusyChange(false);
  }, [busy, onBusyChange]);
  useLayoutEffect(() => { ref.current?.parentElement?.scrollTo(0, 0); }, [view]);

  const saveError = save.isError && <p className={styles.error} role="alert">{save.error instanceof AppError && save.error.code === "launch_notice_changed"
    ? (ko ? "동의 내용이 변경됐어요. 화면을 새로고침하고 다시 확인해 주세요." : "This notice has changed. Refresh and review it again.")
    : save.error instanceof AppError && save.error.status === 422
    ? (ko ? "이메일 주소와 동의 항목을 확인해 주세요." : "Check your email address and permissions.")
    : (ko ? "요청을 완료하지 못했어요. 현재 신청 상태를 확인한 뒤 다시 시도해 주세요." : "Could not complete the request. Check your status and try again.")}</p>;
  const plans = query.data && [
    {
      name: ko ? "무료" : "Free",
      description: ko ? "최근 작업을 기록하고 찾아볼 때" : "For keeping track of recent work",
      price: ko ? "무료" : "Free",
      action: <span className={styles.pill}>{ko ? "무료 베타 이용 중" : "Free beta active"}</span>,
      label: ko ? "출시 예정 기준" : "Proposed limits",
      features: ko ? [
        `정식 문서 ${query.data.document_limit}개`,
        `최신본 + 직전 ${query.data.history_limit}개 열람`,
        "최신본 통합 검색", "삭제 후 7일간 문서 복원", "기록 공간 100 MB",
      ] : [
        `${query.data.document_limit} registered documents`,
        `Read the latest + ${query.data.history_limit} prior revisions`,
        "Search latest versions", "Restore documents for 7 days", "100 MB of storage",
      ],
    },
    {
      name: ko ? "개인" : "Personal",
      description: ko ? "모든 수정 이력을 열람하고 검색할 때" : "For reading and searching your full revision history",
      price: "₩7,900",
      period: ko ? "/월" : "/mo",
      action: subscribed
        ? <span className={styles.pill}>{ko ? "출시 알림 신청 완료" : "Launch email requested"}</span>
        : <Button data-request-notice className={styles.pill} disabled={disabled} onClick={() => switchView("notice")}>
            {ko ? "출시 알림 신청하기" : "Request launch email"}
          </Button>,
      label: ko ? "확장된 혜택" : "Expanded benefits",
      features: ko ? [
        "정식 문서 개수 제한 없음", "모든 수정본 열람", "과거 수정본까지 통합 검색",
        "삭제 후 30일간 문서 복원", "기록 공간 5 GB",
      ] : [
        "Unlimited document count", "Read all revisions", "Search all revisions",
        "Restore documents for 30 days", "5 GB of storage",
      ],
    },
  ];

  return (
    <div ref={ref} className={close ? styles.modal : styles.inline}>
      {(close || inNotice) && <div className={styles.header}>
        <div className={styles.headerStart}>
          {inNotice && <Button type="button" className={styles.back} variant="ghost" size="sm"
            aria-label={t("요금제 비교로 돌아가기")}
            disabled={save.isPending} onClick={() => switchView("plans")}>
            {close ? <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 5l-7 7 7 7" />
            </svg> : <>← {t("요금제 비교로 돌아가기")}</>}
          </Button>}
          <h2 id={title}>{inNotice
            ? (ko ? "개인 요금제 출시 알림" : "Personal plan launch email")
            : (ko ? "개인 요금제 미리보기" : "Personal plan preview")}</h2>
        </div>
        {close && <Button variant="ghost" size="sm" disabled={busy} onClick={close}>{ko ? "닫기" : "Close"}</Button>}
      </div>}
      <div className={styles.content}>
        {inNotice ?
          <section className={styles.notice}>
            <p>{ko ? "개인 요금제가 출시되면 이메일로 한 번 알려드려요." : "Get one email when the Personal plan launches."}</p>
            <form className={styles.group} onSubmit={e => {
              e.preventDefault();
              if (!disabled && choice.collection && choice.launch_email && choice.email.trim()) save.mutate();
            }}>
              <div className={styles.emailRow}>
                <Input autoFocus label={ko ? "알림 받을 이메일" : "Email for this notice"} type="email" required maxLength={254}
                  placeholder="name@example.com" autoComplete="email" value={choice.email} disabled={disabled}
                  onChange={e => setChoice({ ...choice, email: e.target.value })} />
                <Button type="submit" loading={save.isPending}
                  disabled={disabled || !choice.collection || !choice.launch_email || !choice.email.trim()}>
                  {ko ? "출시 알림 신청" : "Request launch email"}
                </Button>
              </div>
              <p className={styles.note}>{ko
                ? "출시 안내 1회를 위해 입력한 이메일, 계정 식별자, 동의 시각과 문안 버전을 보관해요. 발송·신청 취소·탈퇴 시 또는 신청 후 365일 중 가장 이른 때 삭제해요. 두 동의는 알림 신청에만 필요해요. 거절해도 서비스 이용에 영향이 없어요."
                : "We keep your email, account ID, consent time and notice version for one launch email. We delete them at the earliest of delivery, cancellation, account deletion or 365 days. Declining either option only affects this notice."}</p>
              <label className={styles.check}><input type="checkbox" required checked={choice.collection} disabled={disabled}
                onChange={e => setChoice({ ...choice, collection: e.target.checked })} />
                {ko ? "알림용 개인정보 수집·이용에 동의해요 (선택)" : "Collect and use my data for this notice (optional)"}</label>
              <label className={styles.check}><input type="checkbox" required checked={choice.launch_email} disabled={disabled}
                onChange={e => setChoice({ ...choice, launch_email: e.target.checked })} />
                {ko ? "출시 안내 광고성 이메일 1회 수신에 동의해요 (선택)" : "Receive one promotional launch email (optional)"}</label>
              <p className={styles.note}>{t("설정의 요금제에서 언제든 취소할 수 있어요.")}</p>
            </form>
            {saveError}
          </section>
        : <>
          <div className={styles.intro}>
            <strong>{ko ? "지금은 무료 베타예요." : "The beta is free."}</strong>
            <p>{ko ? "아래는 출시 예정안이에요. 지금은 문서 수와 과거 수정본 열람·검색을 제한하지 않아요. 결제나 자동 구독도 없어요."
              : "These are proposed plans. Document counts and revision access and search are unrestricted during beta. No charges or automatic enrollment."}</p>
          </div>
          {query.isError ? <QueryError error={query.error} retry={() => query.refetch()} />
            : !query.data || !plans ? <Skeleton rows={4} /> : <>
            <section className={styles.group}>
              {close && <strong>{ko ? "보유한 정식 문서 " + query.data.document_count.toLocaleString("ko") + "개" :
                query.data.document_count.toLocaleString("en") + " registered documents"}</strong>}
              <div className={styles.plans}>
                {plans.map(plan => (
                  <article className={styles.card} key={plan.name} aria-label={plan.name}>
                    <div className={styles.summary}>
                      <h3>{plan.name}</h3>
                      <p>{plan.description}</p>
                      <div className={styles.price}>
                        <strong>{plan.price}</strong>
                        {plan.period && <><span>{plan.period}</span><small>{ko ? "부가세 포함" : "VAT included"}</small></>}
                      </div>
                      {plan.action}
                    </div>
                    <div className={styles.benefits}>
                      <p>{plan.label}</p>
                      <ul>{plan.features.map(feature => (
                        <li key={feature}><Checkmark size={16} />{feature}</li>
                      ))}</ul>
                    </div>
                  </article>
                ))}
              </div>
              {subscribed ? <div className={styles.subscribed}>
                <p ref={statusRef} role="status" tabIndex={-1}>{ko ? subscribed + " 주소로 알림을 신청했어요." : "Requested at " + subscribed + "."}</p>
                <Button variant="secondary" disabled={disabled} loading={save.isPending} onClick={() => save.mutate()}>
                  {ko ? "알림 신청 취소" : "Cancel launch email"}
                </Button>
              </div> : save.isSuccess && !save.data.masked_email && <p ref={statusRef} role="status" tabIndex={-1}>{ko ? "신청을 취소하고 알림용 이메일을 삭제했어요." : "Request cancelled. Your launch email address was deleted."}</p>}
              {saveError}
              <div className={styles.notes}>
                <p>{ko ? "정식 문서 수는 모든 저장소를 합산하며 매월 초기화되지 않아요. 저장 용량은 별도로 적용돼요."
                  : "Documents count across all repositories and do not reset monthly. Storage limits apply separately."}</p>
                <p>{ko ? "구독이 끝나도 기록은 보존되고 최신본은 계속 열람·검색할 수 있어요. 새 문서 등록과 과거 수정본 열람·검색에는 무료 요금제 기준이 적용돼요."
                  : "After your subscription ends, records are preserved. You can still read and search the latest versions. Free limits apply to new documents and to reading and searching older revisions."}</p>
                <p>{ko ? "구독이 끝나면 삭제한 문서는 기존 복원 기한과 무료 요금제 전환 후 7일 중 더 이른 날까지 복원할 수 있어요."
                  : "When your subscription ends, you can restore deleted documents until their original deadline or 7 days after switching to Free, whichever comes first."}</p>
                {close && <p>{ko ? "두 요금제 모두 로컬 자동 기록·검색, CLI·MCP 제출, 검토함, 그래프와 타임라인을 제공해요."
                  : "Both plans include local logging and search, CLI and MCP submissions, review, graphs and timelines."}</p>}
              </div>
            </section>
            {analytics && <PlanFeedback answer={answer} setAnswer={setAnswer} status={submit.status}
              onSubmit={() => answer && submit.mutate(answer)} />}
          </>}
        </>}
      </div>
    </div>
  );
}

const answers: [Feedback, string, string][] = [
  ["more_documents", "문서를 더 등록하고 싶어요", "Register more documents"],
  ["full_history", "예전 수정본을 열어보고 싶어요", "Read older revisions"],
  ["history_search", "이력까지 검색하고 싶어요", "Search revision history"],
  ["restore", "복원 기간이 길면 좋아요", "Longer recovery window"],
  ["storage", "기록 공간이 더 필요해요", "More storage"],
  ["free_enough", "무료로 충분해요", "Free is enough"],
  ["local_enough", "로컬 기록으로 충분해요", "Local records are enough"],
  ["price", "가격이 부담돼요", "Too expensive"],
  ["not_yet", "아직 판단하기 어려워요", "Too early to decide"],
];

function PlanFeedback({ answer, setAnswer, status, onSubmit }: {
  answer: Feedback | "";
  setAnswer: (value: Feedback | "") => void;
  status: "idle" | "pending" | "success" | "error";
  onSubmit: () => void;
}) {
  const ko = useLocale().locale === "ko";
  if (status === "success") return <p role="status">{ko ? "의견을 보내주셔서 감사해요." : "Thanks for sharing your feedback."}</p>;
  return <div className={styles.feedback}>
    <label>{ko ? "구독을 결정할 때 가장 큰 이유는 무엇인가요? (선택)" : "What matters most to your decision? (optional)"}
      <select value={answer} disabled={status === "pending"} onChange={e => setAnswer(e.target.value as Feedback | "")}>
        <option value="">{ko ? "하나 선택하기" : "Choose one"}</option>
        {answers.map(([key, kr, en]) => <option key={key} value={key}>{ko ? kr : en}</option>)}
      </select>
    </label>
    <Button variant="secondary" disabled={!answer} loading={status === "pending"} onClick={onSubmit}>
      {ko ? "의견 보내기" : "Send feedback"}
    </Button>
    {status === "error" && <p role="alert">{ko ? "다시 시도해 주세요." : "Please try again."}</p>}
  </div>;
}
