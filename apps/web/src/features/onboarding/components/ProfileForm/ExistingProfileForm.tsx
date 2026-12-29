"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button/Button";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { messages } from "@/constants/messages";
import { useSession } from "@/features/session/SessionProvider";
import { loadProfile, saveProfile, type Profile as SavedProfile } from "@/features/settings/api";
import { useSignOut } from "@/features/settings/use-sign-out";
import { useLocale } from "@/i18n/LocaleProvider";
import { AppError } from "@/lib/http/app-error";
import type { Profile } from "../../api";
import { toBirthDate } from "../../model/birth-date";
import { ProfileFormFields } from "./ProfileFormFields";
import shared from "../OnboardingForm.module.scss";

const NEXT_STEP = "/onboarding/interests";

/** Lets a signed-in user who came back from the next step review and change the saved profile. */
export function ExistingProfileForm() {
  const { t } = useLocale();
  const { id } = useSession();
  const router = useRouter();
  const client = useQueryClient();
  const profile = useQuery({
    queryKey: [id, "onboarding-profile"], queryFn: loadProfile,
    // Always start from the server value, and never replace it while the user is editing.
    gcTime: 0, staleTime: Infinity,
  });
  const [baseline, setBaseline] = useState<SavedProfile | null>(null);
  const save = useMutation({
    mutationFn: ({ initial, next }: { initial: SavedProfile; next: Profile }) => saveProfile(initial, {
      ...initial, nickname: next.nickname, birth_date: toBirthDate(next.birth), occupations: next.occupations,
    }, next.avatar, setBaseline),
    onSettled: () => { void client.invalidateQueries({ queryKey: ["session"] }); },
    onSuccess: () => router.push(NEXT_STEP),
  });
  const signOut = useSignOut({ preserveApprovalReturn: true });
  if (profile.isPending) return <Skeleton label={t("불러오는 중")} rows={5} />;
  if (profile.isError) return <QueryError title={t("프로필을 불러오지 못했어요")} error={profile.error} retry={() => profile.refetch()} />;

  const initial = profile.data;
  const savedBaseline = baseline ?? initial;
  const code = save.error instanceof AppError ? save.error.code : undefined;
  const nicknameError = code === "nickname_required" ? t(messages.profile.nicknameRequired)
    : code === "nickname_length" ? t(messages.profile.nicknameLength) : undefined;
  const saving = save.isPending || save.isSuccess;
  const signingOut = signOut.isPending || signOut.isSuccess;
  const busy = saving || signingOut;
  return (
    <ProfileFormFields
      title={t("프로필을 확인하고 수정해 주세요")}
      initial={{
        nickname: initial.nickname ?? "", birthDate: initial.birth_date ?? "", occupations: initial.occupations,
        photoSrc: initial.image_id ? `/api/users/me/profile/image?v=${initial.image_id}` : undefined,
      }}
      disabled={busy}
      serverNicknameError={nicknameError}
      onNicknameChange={() => { if (nicknameError) save.reset(); }}
      onAttempt={() => { if (signOut.isError) signOut.reset(); }}
      onSubmit={(next) => save.mutate({ initial: savedBaseline, next })}
      actions={(readingPhoto) => <>
        <Button variant="ghost" disabled={saving || signOut.isSuccess} loading={signOut.isPending} onClick={() => { if (save.isError) save.reset(); signOut.mutate("logout"); }}>{t("취소")}</Button>
        <Button type="submit" size="md" disabled={readingPhoto || signingOut} loading={saving}>{t("저장하고 다음")}</Button>
      </>}
    >
      {save.isError && !nicknameError && (
        <p role="alert" className={shared.error}>{t("프로필을 저장하지 못했어요. 다시 시도해 주세요.")}</p>
      )}
      {signOut.isError && (
        <p role="alert" className={shared.error}>{t("로그아웃하지 못했어요. 다시 시도해 주세요.")}</p>
      )}
    </ProfileFormFields>
  );
}
