import { cookies } from "next/headers";
import { SessionProvider } from "@/features/session/SessionProvider";
import { ExistingProfileForm } from "@/features/onboarding/components/ProfileForm/ExistingProfileForm";
import { pageTitle } from "@/i18n/server";
import { OnboardingImage } from "@/components/layout/OnboardingShell/OnboardingImage";
import { OnboardingShell } from "@/components/layout/OnboardingShell/OnboardingShell";
import { ProfileForm } from "@/features/onboarding/components/ProfileForm/ProfileForm";

export const generateMetadata = () => pageTitle("프로필 입력 · Crowdians");


export default async function OnboardingProfilePage() {
  const pendingSignup = (await cookies()).has("onboardingPending");
  return (
    <OnboardingShell step={1} pendingSignup={pendingSignup} illustration={<OnboardingImage src="/assets/onboarding/profile.webp" width={586} height={780} />}>
      {pendingSignup ? <ProfileForm />
        : <SessionProvider fallback={<div aria-busy="true" />}><ExistingProfileForm /></SessionProvider>}
    </OnboardingShell>
  );
}
