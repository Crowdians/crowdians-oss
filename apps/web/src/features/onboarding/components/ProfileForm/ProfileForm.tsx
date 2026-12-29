"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button/Button";
import { messages } from "@/constants/messages";
import { SIGN_OUT_MUTATION_KEY } from "@/features/settings/use-sign-out";
import { approvalReturn, withApprovalReturn } from "@/lib/session-path";
import { AppError } from "@/lib/http/app-error";
import { onboardingApi, type Profile } from "../../api";
import { ONBOARDING_TRANSITION_KEY } from "../../model/steps";
import { ProfileFormFields } from "./ProfileFormFields";
import shared from "../OnboardingForm.module.scss";

function returnToLogin() {
  const next = new URLSearchParams(window.location.search).get("next");
  window.location.replace(withApprovalReturn("/login", next));
}

function continueAfterProfile() {
  const next = new URLSearchParams(window.location.search).get("next");
  window.location.replace(approvalReturn(next) ?? "/onboarding/interests");
}

/** Completes a pending sign-up. Leaving the page cancels it. */
export function ProfileForm() {
  const { t: msg } = useLocale();
  const client = useQueryClient();
  const pending = useQuery({ queryKey: ["pending-signup"], queryFn: onboardingApi.checkPending, retry: false, refetchOnWindowFocus: false });
  const leaving = useMutationState({
    filters: { mutationKey: SIGN_OUT_MUTATION_KEY },
    select: (mutation) => mutation.state.status === "pending" || mutation.state.status === "success",
  }).some(Boolean);
  const leavingRef = useRef(leaving);
  leavingRef.current = leaving;
  const busy = useRef(false);
  const cancel = useMutation({
    mutationKey: ONBOARDING_TRANSITION_KEY,
    mutationFn: onboardingApi.cancelPending,
    onSettled: returnToLogin,
  });
  const { mutate: discard } = cancel;
  useEffect(() => {
    if (!window.history.state?.pendingSignup) window.history.pushState({ pendingSignup: true }, "", window.location.href);
    function back() {
      if (busy.current || leavingRef.current || client.isMutating({ mutationKey: SIGN_OUT_MUTATION_KEY }) > 0) return;
      busy.current = true;
      discard();
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [client, discard]);
  const save = useMutation({
    mutationKey: ONBOARDING_TRANSITION_KEY,
    mutationFn: onboardingApi.saveProfile,
    onSuccess: (uploaded) => {
      if (uploaded) continueAfterProfile();
    },
    onError: () => { busy.current = false; },
  });

  const expired = [pending.error, save.error].some((error) => error instanceof AppError && error.status === 401);
  useEffect(() => {
    if (expired && !leavingRef.current) returnToLogin();
  }, [expired]);

  // 서버 검증 오류(클라이언트 검증을 통과했지만 서버가 거절한 경우)도 같은 문구로 보여 준다.
  const serverCode = save.error instanceof AppError ? save.error.code : undefined;
  const serverNicknameError = serverCode === "nickname_required" ? msg(messages.profile.nicknameRequired) : serverCode === "nickname_length" ? msg(messages.profile.nicknameLength) : undefined;
  const loadFailed = !expired && (pending.isError || pending.data === false);
  const saveFailed = !expired && save.isError && !serverNicknameError;

  async function submit(profile: Profile) {
    if (busy.current || leavingRef.current || client.isMutating({ mutationKey: SIGN_OUT_MUTATION_KEY }) > 0) return;
    if (!pending.data) {
      const checked = await pending.refetch();
      if (!checked.data || busy.current || leavingRef.current || client.isMutating({ mutationKey: SIGN_OUT_MUTATION_KEY }) > 0) return;
    }
    busy.current = true;
    save.mutate(profile);
  }

  if (save.isSuccess && !save.data) return (
    <div>
      <p role="alert" className={shared.subtitle}>{msg("가입이 완료됐어요. 사진은 환경설정에서 다시 등록해 주세요.")}</p>
      <div className={shared.actions}><Button disabled={leaving} onClick={() => continueAfterProfile()}>{msg("다음")}</Button></div>
    </div>
  );

  return (
    <ProfileFormFields
      title={msg("프로필을 입력해주세요")}
      disabled={save.isPending || cancel.isPending || leaving}
      serverNicknameError={serverNicknameError}
      onNicknameChange={() => { if (serverNicknameError) save.reset(); }}
      onAttempt={() => { if (save.isError) save.reset(); }}
      onSubmit={submit}
      actions={(readingPhoto) => <>
        <Button variant="ghost" disabled={save.isPending || leaving} loading={cancel.isPending} onClick={() => { if (busy.current || leavingRef.current) return; busy.current = true; discard(); }}>{msg("취소")}</Button>
        <Button type="submit" size="md" disabled={cancel.isPending || leaving || readingPhoto} loading={save.isPending || pending.isFetching}>{msg("저장하고 다음")}</Button>
      </>}
    >
      {loadFailed && (
        <p role="alert" className={shared.error}>{msg("가입 정보를 불러오지 못했어요.")}</p>
      )}
      {saveFailed && (
        <p role="alert" className={shared.error}>
          {serverCode === "invalid_request"
            ? msg("입력한 내용을 확인하고 다시 시도해 주세요.")
            : msg("예상하지 못한 오류가 발생했어요. 잠시 후 다시 시도해 주세요.")}
        </p>
      )}
    </ProfileFormFields>
  );
}
