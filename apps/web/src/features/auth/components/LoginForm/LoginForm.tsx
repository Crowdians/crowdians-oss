"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useMutation } from "@tanstack/react-query";
import { clearExpiredDocumentWorkspace } from "@/features/documents/model/document-workspace";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import { PasswordInput } from "@/components/ui/PasswordInput/PasswordInput";
import { messages } from "@/constants/messages";
import { withApprovalReturn } from "@/lib/session-path";
import { startPathFor } from "@/features/onboarding/model/steps";
import { authApi } from "../../api";
import { errorCode, generalAuthMessage } from "../../model/errors";
import { AuthHeader } from "../AuthHeader/AuthHeader";
import page from "../AuthPage/AuthPage.module.scss";
import { OAuthButtons } from "../OAuthButtons/OAuthButtons";
import { TermsNotice } from "../TermsNotice/TermsNotice";
import { TextLink } from "../TextLink/TextLink";

export function LoginForm({ emailEnabled, oauthError, next }: { next: string; emailEnabled: boolean; oauthError?: string }) {
  const { t: msg } = useLocale();
  // 쿠키 갱신 경로에서 서버가 로그인으로 보낸 경우에도 이전 작업 공간을 정리한다.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("next")) return;
    try {
      const owner = sessionStorage.getItem("crowdians.workspaceOwner");
      if (owner) clearExpiredDocumentWorkspace(owner);
      sessionStorage.removeItem("crowdians.workspaceOwner");
    } catch { /* Storage is blocked. */ }
  }, []);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: authApi.login,
    onSuccess: (account) => window.location.replace(new URL("pending" in account ? startPathFor(account, next) : next, window.location.origin).href),
  });
  // 서버는 어느 쪽이 틀렸는지 알려주지 않으므로 두 필드에 같은 문구를 보여준다(Pixso 로그인/오류).
  const credentialsError = errorCode(login.error) === "invalid_credentials" ? msg(messages.login.error) : undefined;
  const generalError = login.isError && !credentialsError ? generalAuthMessage(login.error, msg) : undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ email: email.trim(), password });
  }

  return (
    <div className={page.column}>
      <AuthHeader title={msg("로그인")} />
      {oauthError && <p role="alert" className={page.alert}>{msg(oauthError)}</p>}
      <OAuthButtons next={next} showDivider={emailEnabled} />
      {emailEnabled ? (
        <form className={page.form} onSubmit={handleSubmit} noValidate>
          <div className={page.fields}>
            <Input label={msg("이메일")} type="email" autoComplete="email" value={email} error={credentialsError} onChange={(e) => setEmail(e.target.value)} />
            <PasswordInput label={msg("비밀번호")} autoComplete="current-password" value={password} error={credentialsError} onChange={(e) => setPassword(e.target.value)} />
            <div className={page.row}>
              <TextLink href={withApprovalReturn("/forgot-password", next)} tone="muted" className={page.small}>{msg("비밀번호를 잊으셨나요?")}</TextLink>
            </div>
          </div>
          {generalError && <p role="alert" className={page.alert}>{generalError}</p>}
          <Button type="submit" size="lg" loading={login.isPending}>{msg("로그인")}</Button>
          <p className={page.footer}>
            <span>{msg("계정이 없나요?")}</span>
            <TextLink href={withApprovalReturn("/signup", next)}>{msg("회원가입")}</TextLink>
          </p>
          <TermsNotice />
        </form>
      ) : <TermsNotice />}
    </div>
  );
}
