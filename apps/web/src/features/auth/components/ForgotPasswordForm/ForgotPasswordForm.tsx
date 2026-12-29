"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useMutation } from "@tanstack/react-query";
import { withApprovalReturn } from "@/lib/session-path";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import { messages } from "@/constants/messages";
import { authApi } from "../../api";
import { generalAuthMessage } from "../../model/errors";
import { isValidEmail } from "../../model/validation";
import { AuthHeader } from "../AuthHeader/AuthHeader";
import page from "../AuthPage/AuthPage.module.scss";
import { TextLink } from "../TextLink/TextLink";

export function ForgotPasswordForm({ nextPath }: { nextPath?: string }) {
  const { t: msg } = useLocale();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [formatError, setFormatError] = useState(false);
  // 요청이 접수되면 인증번호 입력 화면으로 이동한다.
  const request = useMutation({
    mutationFn: authApi.requestPasswordReset,
    onSuccess: (delivery) => router.push(withApprovalReturn(`/verify-email?purpose=password-reset&email=${encodeURIComponent(delivery.email)}&exp=${delivery.expiresAt}&rs=${delivery.resendAt}`, nextPath)),
  });
  const fieldError = formatError ? msg(messages.signUp.emailError) : undefined;
  const generalError = request.isError ? generalAuthMessage(request.error, msg) : undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const valid = isValidEmail(email);
    setFormatError(!valid);
    if (valid) request.mutate(email.trim());
  }

  return (
    <div className={page.column}>
      <AuthHeader title={msg("비밀번호 찾기")} description={msg("가입한 이메일이면 재설정 인증번호를 보내드려요.")} />
      <form className={page.form} onSubmit={handleSubmit} noValidate>
        <Input label={msg("가입한 이메일")} type="email" autoComplete="email" value={email} error={fieldError} onChange={(e) => setEmail(e.target.value)} />
        {generalError && <p role="alert" className={page.alert}>{generalError}</p>}
        <Button type="submit" size="lg" loading={request.isPending}>{msg("재설정 메일 받기")}</Button>
        <p className={page.footerCenter}><TextLink href={withApprovalReturn("/login", nextPath)} tone="muted">{msg("로그인으로 돌아가기")}</TextLink></p>
      </form>
    </div>
  );
}
