"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { declined, type AccountChoice } from "./api";
import { ConsentItems, ConsentNote, type ConsentScope } from "./ConsentItems";
import styles from "./ConsentPrompt.module.scss";

type Props = { scope: ConsentScope; pending?: boolean; onSave: (choice: AccountChoice) => void };

// 배너는 안내만 하고 동의는 내용을 볼 수 있는 대화상자에서 받는다. 대화상자를 닫으면 저장하지 않고 배너로 돌아간다.
export function ConsentPrompt({ scope, pending, onSave }: Props) {
  const ko = useLocale().locale === "ko";
  const visit = scope === "visit";
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(declined);
  const [round, setRound] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  // 열 때마다 체크와 펼침을 처음 상태로 되돌린다.
  function start() {
    setChoice(declined);
    setRound(value => value + 1);
    setOpen(true);
  }
  const close = () => { if (!pending) setOpen(false); };
  const all = choice.collection && choice.transfer;
  const subject = ko ? visit ? "방문 통계" : "이용 통계" : visit ? "visit statistics" : "usage statistics";

  return <>
    <aside data-consent-banner aria-label={ko ? `${subject} 동의` : `Consent to ${subject}`} className={clsx(styles.banner, !visit && styles.workspace, open && styles.covered)}>
      <strong>{ko ? "더 편리한 Crowdians를 만들고 있어요" : "We’re making Crowdians easier to use"}</strong>
      <p>{ko ? `어떤 기능이 도움이 되는지 알 수 있도록 ${subject} 수집에 참여해 주세요. 참여하지 않아도 그대로 이용할 수 있어요.` :
        `Share ${subject} to help us learn which features are useful. You can keep using Crowdians either way.`}</p>
      <div className={styles.actions}>
        <Button variant="secondary" disabled={pending} onClick={() => onSave(declined)}>{ko ? "거부" : "Decline"}</Button>
        <Button disabled={pending} aria-haspopup="dialog" onClick={start}>{ko ? "동의하기" : "Agree"}</Button>
      </div>
    </aside>
    <dialog ref={ref} className={styles.dialog} aria-labelledby="consent-title" onClose={() => setOpen(false)}
      onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className={styles.content}>
        <header className={styles.header}>
          <h2 id="consent-title">{ko ? `${subject} 수집에 참여할까요?` : `Share ${subject}?`}</h2>
          <button type="button" className={styles.close} aria-label={ko ? "닫기" : "Close"} disabled={pending} onClick={close}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="m4 4 8 8m0-8-8 8" /></svg>
          </button>
        </header>
        <div className={styles.body}>
          <label className={styles.all}><input type="checkbox" checked={all} disabled={pending}
            onChange={e => setChoice({ collection: e.target.checked, transfer: e.target.checked })} />{ko ? "모두 동의" : "Agree to all"}</label>
          <div className={styles.items}><ConsentItems key={round} scope={scope} value={choice} disabled={pending} onChange={setChoice} /></div>
          <div className={styles.note}><ConsentNote /></div>
        </div>
        <div className={styles.actions}>
          <Button variant="secondary" disabled={pending} onClick={() => onSave(declined)}>{ko ? "모두 거부" : "Decline all"}</Button>
          <Button loading={pending} disabled={!choice.collection && !choice.transfer} onClick={() => onSave(choice)}>{ko ? "선택 저장" : "Save choices"}</Button>
        </div>
      </div>
    </dialog>
  </>;
}
