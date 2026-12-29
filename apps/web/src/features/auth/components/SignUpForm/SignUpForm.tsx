"use client";

import { withApprovalReturn } from "@/lib/session-path";
import { useLocale } from "@/i18n/LocaleProvider";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import { PasswordInput } from "@/components/ui/PasswordInput/PasswordInput";
import { messages } from "@/constants/messages";
import { authApi } from "../../api";
import { generalAuthMessage } from "../../model/errors";
import { isValidEmail, isValidPassword } from "../../model/validation";
import { AuthHeader } from "../AuthHeader/AuthHeader";
import page from "../AuthPage/AuthPage.module.scss";
import { OAuthButtons } from "../OAuthButtons/OAuthButtons";
import { TermsNotice } from "../TermsNotice/TermsNotice";
import { TextLink } from "../TextLink/TextLink";

export function SignUpForm({ nextPath }: { nextPath?: string }) {
  const { t: msg } = useLocale();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const signUp = useMutation({
    mutationFn: authApi.signUp,
    onSuccess: (delivery) => router.push(withApprovalReturn(`/verify-email?purpose=signup&email=${encodeURIComponent(delivery.email)}&exp=${delivery.expiresAt}&rs=${delivery.resendAt}`, nextPath)),
  });
  const generalError = signUp.isError ? generalAuthMessage(signUp.error, msg) : undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const next = {
      email: isValidEmail(email) ? undefined : msg(messages.signUp.emailError),
      password: isValidPassword(password) ? undefined : msg(messages.signUp.passwordError),
    };
    setErrors(next);
    if (next.email || next.password) return;
    signUp.mutate({ email: email.trim(), password });
  }

  return (
    <div className={page.column}>
      <AuthHeader title={msg("회원가입")} />
      <OAuthButtons signup next={nextPath} />
      <form className={page.form} onSubmit={handleSubmit} noValidate>
        <div className={page.fields}>
          <Input label={msg("이메일")} type="email" autoComplete="email" value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
          <PasswordInput label={msg("비밀번호")} autoComplete="new-password" value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {generalError && <p role="alert" className={page.alert}>{generalError}</p>}
        <Button type="submit" size="lg" loading={signUp.isPending}>{msg("회원가입")}</Button>
        <p className={page.footer}>
          <span>{msg("이미 계정이 있다면")}</span>
          <TextLink href={withApprovalReturn("/login", nextPath)}>{msg("로그인")}</TextLink>
        </p>
        <TermsNotice />
      </form>
    </div>
  );
}
