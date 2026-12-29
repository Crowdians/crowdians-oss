"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { messages } from "@/constants/messages";
import { withApprovalReturn } from "@/lib/session-path";
import { startPathFor } from "@/features/onboarding/model/steps";
import { authApi, type VerifyPurpose } from "../../api";
import { errorCode, generalAuthMessage } from "../../model/errors";
import { formatClock, useRemainingSeconds } from "../../model/use-countdown";
import { OTP_LENGTH } from "../../model/validation";
import { AuthHeader } from "../AuthHeader/AuthHeader";
import { OtpInput } from "../OtpInput/OtpInput";
import styles from "./VerifyEmailForm.module.scss";

const DESTINATIONS: Record<VerifyPurpose, { back: string }> = {
  signup: { back: "/signup" },
  "password-reset": { back: "/forgot-password" },
};

function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5l-7 7 7 7M5 12h14" />
    </svg>
  );
}

type Props = { nextPath?: string; email: string; purpose: VerifyPurpose; expiresAt: number; resendAt: number };

export function VerifyEmailForm({ nextPath, email, purpose, expiresAt: initialExpiresAt, resendAt: initialResendAt }: Props) {
  const { t: msg } = useLocale();
  const [code, setCode] = useState("");
  const [incomplete, setIncomplete] = useState(false);
  const [expiresAt, setExpiresAt] = useState(initialExpiresAt);
  const [resendAt, setResendAt] = useState(initialResendAt);
  const expiresIn = useRemainingSeconds(expiresAt);
  const resendIn = useRemainingSeconds(resendAt);

  const verify = useMutation({
    mutationFn: authApi.verifyEmail,
    // 가입 확인 후 온보딩 또는 홈으로, 재설정 확인은 새 비밀번호 화면으로 보낸다.
    onSuccess: (account) => window.location.replace(new URL(account ? startPathFor(account, nextPath) : withApprovalReturn("/reset-password", nextPath), window.location.origin).href),
  });
  const resend = useMutation({
    mutationFn: authApi.resendVerification,
    onSuccess: (delivery) => {
      setCode("");
      verify.reset();
      setExpiresAt(delivery.expiresAt);
      setResendAt(delivery.resendAt);
    },
  });

  const codeRejected = ["code_mismatch", "code_expired"].includes(errorCode(verify.error) ?? "");
  const hasCodeError = codeRejected || incomplete;
  const otherError = (verify.isError && !codeRejected ? verify.error : undefined) ?? (resend.isError ? resend.error : undefined);
  const clock = formatClock(expiresIn);
  const cooldown = formatClock(resendIn);

  function handleChange(next: string) {
    setCode(next);
    setIncomplete(false);
    if (verify.isError) verify.reset();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (code.length !== OTP_LENGTH) {
      setIncomplete(true);
      return;
    }
    verify.mutate({ email, code, purpose });
  }

  return (
    <>
      <Link href={withApprovalReturn(DESTINATIONS[purpose].back, nextPath)} className={styles.back}><BackIcon />{msg("돌아가기")}</Link>
      <div className={styles.column}>
        <AuthHeader
          title={msg("이메일을 확인해주세요")}
          description={purpose === "signup"
            ? msg("가입할 수 있는 주소라면 {0}으로 6자리 인증번호가 도착해요. 이미 가입하셨다면 로그인해 주세요.", email)
            : msg("가입한 주소라면 {0}으로 6자리 인증번호가 도착해요. 메일함과 스팸함을 확인해 주세요.", email)}
          descriptionSize={16}
        />
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.codeArea}>
            <OtpInput value={code} onChange={handleChange} invalid={hasCodeError} disabled={verify.isPending} />
            {hasCodeError && <p role="alert" className={styles.error}>{msg(messages.verifyEmail.codeError)}</p>}
            {otherError && <p role="alert" className={styles.error}>{generalAuthMessage(otherError, msg)}</p>}
            <p className={styles.timer} aria-label={msg("남은 시간")} suppressHydrationWarning>{clock.minutes} : {clock.seconds}</p>
          </div>
          <Button type="submit" size="lg" loading={verify.isPending}>{msg("인증하기")}</Button>
        </form>
        <p className={styles.resend}>
          <span>{msg("메일이 오지 않았나요?")}</span>
          <button type="button" className={styles.resendButton} disabled={resendIn > 0 || resend.isPending} onClick={() => resend.mutate({ email, purpose })}>
            <span suppressHydrationWarning>{msg("인증 번호 재발송")}{resendIn > 0 && ` (${cooldown.minutes}:${cooldown.seconds})`}</span>
          </button>
        </p>
      </div>
    </>
  );
}
