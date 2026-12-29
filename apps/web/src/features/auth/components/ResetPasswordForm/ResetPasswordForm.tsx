"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useMutation } from "@tanstack/react-query";
import { withApprovalReturn } from "@/lib/session-path";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { PasswordInput } from "@/components/ui/PasswordInput/PasswordInput";
import { messages } from "@/constants/messages";
import { authApi } from "../../api";
import { errorCode, generalAuthMessage } from "../../model/errors";
import { isValidPassword } from "../../model/validation";
import { AuthHeader } from "../AuthHeader/AuthHeader";
import page from "../AuthPage/AuthPage.module.scss";

export function ResetPasswordForm({ nextPath }: { nextPath?: string }) {
  const { t: msg } = useLocale();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [invalid, setInvalid] = useState(false);
  const reset = useMutation({
    mutationFn: authApi.resetPassword,
    onSuccess: () => router.push(withApprovalReturn("/login", nextPath)),
    // 인증번호 확인 없이(또는 10분이 지나) 들어온 경우 처음부터 다시 진행한다.
    onError: (error) => { if (errorCode(error) === "invalid_reset") router.replace(withApprovalReturn("/forgot-password", nextPath)); },
  });
  const generalError = reset.isError && errorCode(reset.error) !== "invalid_reset" ? generalAuthMessage(reset.error, msg) : undefined;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const valid = isValidPassword(password);
    setInvalid(!valid);
    if (valid) reset.mutate({ password });
  }

  return (
    <div className={page.column}>
      <AuthHeader title={msg("비밀번호 재설정")} description={msg("비밀번호를 재설정하면 모든 기기에서 로그아웃되고 CLI·MCP 연결이 해제돼요.")} />
      <form className={page.form} onSubmit={handleSubmit} noValidate>
        <PasswordInput label={msg("새 비밀번호")} autoComplete="new-password" value={password} error={invalid ? msg(messages.signUp.passwordError) : undefined} onChange={(e) => setPassword(e.target.value)} />
        {generalError && <p role="alert" className={page.alert}>{generalError}</p>}
        <Button type="submit" size="lg" loading={reset.isPending}>{msg("비밀번호 변경하기")}</Button>
      </form>
    </div>
  );
}
