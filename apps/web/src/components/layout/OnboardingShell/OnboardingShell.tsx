"use client";

import { useIsMutating } from "@tanstack/react-query";
import { onboardingApi } from "@/features/onboarding/api";
import { ONBOARDING_TRANSITION_KEY } from "@/features/onboarding/model/steps";
import { useSignOut } from "@/features/settings/use-sign-out";
import { useLocale } from "@/i18n/LocaleProvider";
import type { MessageKey } from "@/i18n/messages";
import clsx from "clsx";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./OnboardingShell.module.scss";

export const ONBOARDING_STEPS = 4;

type Props = {
  /** 현재 단계(1~4). 이전 단계는 완료 색으로 표시한다. */
  step: number;
  /** 왼쪽 일러스트. OnboardingImage 또는 PersonaLetter. */
  illustration: ReactNode;
  pendingSignup?: boolean;
  backHref?: string;
  backLabel?: MessageKey;
  skipHref?: string;
  children: ReactNode;
};

export function OnboardingShell({ step, illustration, pendingSignup = false, backHref, backLabel = "돌아가기", skipHref, children }: Props) {
  const { t: msg } = useLocale();
  const onboardingBusy = useIsMutating({ mutationKey: ONBOARDING_TRANSITION_KEY }) > 0;
  const leave = useSignOut({
    redirectTo: "/",
    beforeLogout: pendingSignup ? () => onboardingApi.cancelPending() : undefined,
  });
  const leaving = leave.isPending || leave.isSuccess;
  const disabled = leaving || onboardingBusy;
  const hasNav = Boolean(backHref || skipHref);
  return (
    <div className={clsx(styles.root, (step === 2 || step === 3 || step === 4) && styles.scrollable)}>
      <header className={styles.brand}>
        <button
          type="button"
          className={styles.brandButton}
          aria-label={msg("Crowdians 홈")}
          aria-busy={leaving || undefined}
          disabled={disabled}
          onClick={() => { if (!disabled) leave.mutate("logout"); }}
        >
          <Image src="/assets/auth/logo-mark.svg" alt="" width={48} height={48} />
          <span className={styles.brandName}>Crowdians</span>
        </button>
        {leave.isError && (
          <p role="alert" className={styles.brandError}>
            {msg(pendingSignup ? "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요" : "로그아웃하지 못했어요. 다시 시도해 주세요.")}
          </p>
        )}
      </header>
      {illustration}
      <ol className={styles.stepper} aria-label={msg("온보딩 {0}단계 중 {1}단계", ONBOARDING_STEPS, step)}>
        {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
          <li
            key={i}
            aria-current={i + 1 === step ? "step" : undefined}
            className={clsx(styles.segment, i + 1 < step && styles.done, i + 1 === step && styles.current)}
          />
        ))}
      </ol>
      <main className={clsx(styles.content, hasNav && styles.withNav)}>
        {hasNav && (
          <nav className={styles.nav}>
            {backHref ? (
              <Link href={backHref} className={styles.back}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5l-7 7 7 7M5 12h14" /></svg>
                {msg(backLabel)}
              </Link>
            ) : <span />}
            {skipHref && <Link href={skipHref} className={styles.skip}>{msg("건너뛰기")}</Link>}
          </nav>
        )}
        {children}
      </main>
    </div>
  );
}
