"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useRouter } from "next/navigation";
import { RepositoryCreateForm } from "@/features/repositories/components/RepositoryCreateForm/RepositoryCreateForm";
import shared from "../OnboardingForm.module.scss";

// 온보딩 3단계: 저장소 생성 폼에 온보딩 제목을 붙이고, 만든 뒤 CLI 연결로 이동한다.
export function RepositoryForm() {
  const { t: msg } = useLocale();
  const router = useRouter();
  return (
    <RepositoryCreateForm
      intro={
        <div className={shared.header}>
          <h1 className={shared.title}>{msg("새 저장소를 생성해주세요")}</h1>
          <p className={shared.subtitle}>{msg("저장소를 만들면 바로 AI를 연결할 수 있어요. 건너뛰면 홈으로 이동해요.")}</p>
        </div>
      }
      onCreated={(repo) => router.push("/onboarding/connect?repository=" + encodeURIComponent(repo.id))}
    />
  );
}
