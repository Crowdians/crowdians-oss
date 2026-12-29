"use client";

import { useSessionQuery } from "@/features/session/SessionProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import styles from "./PersonaLetter.module.scss";

// 온보딩 연결·동의 단계에 표시하는 환영 편지.
const lines = [
  "알림 시간은 누가 정해야 할까요?",
  "오늘 나눈 대화에서 중요한 결정을 골라 보세요.",
  "검토함에서 내용을 확인한 뒤 저장소에 남길 수 있어요.",
  "",
  "다음 대화에서 이 결정을 다시 찾아볼 수 있습니다.",
];

export function PersonaLetter() {
  const { t: msg } = useLocale();
  const nickname = useSessionQuery().data?.displayName;
  return (
    <div className={styles.root} aria-hidden="true">
      <Image src="/assets/onboarding/paper.webp" alt="" width={570} height={707} className={styles.paper} priority />
      <div className={styles.lines}>
        {Array.from({ length: 13 }, (_, i) => <span key={i} className={styles.line} style={{ top: 71 + i * 49 }} />)}
      </div>
      {nickname && (
        <p className={styles.to}><span>To.</span><span>{msg("{0}님께", nickname)}</span></p>
      )}
      <p className={styles.intro}>{msg("첫 기록을 시작해 보세요.")}</p>
      {lines.map((line, i) => <p key={i} className={styles.body} style={{ top: 140 + i * 49 }}>{line && msg(line)}</p>)}
      <p className={styles.from}><span>From.</span><span>{msg("Crowdians 팀")}</span></p>
    </div>
  );
}
