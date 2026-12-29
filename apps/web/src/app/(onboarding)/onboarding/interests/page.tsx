import { pageTitle } from "@/i18n/server";
import { OnboardingImage } from "@/components/layout/OnboardingShell/OnboardingImage";
import { OnboardingShell } from "@/components/layout/OnboardingShell/OnboardingShell";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { InterestsForm } from "@/features/onboarding/components/InterestsForm/InterestsForm";
import { SessionProvider } from "@/features/session/SessionProvider";

export const generateMetadata = () => pageTitle("관심사와 경험 · Crowdians");


export default function OnboardingInterestsPage() {
  return (
    <OnboardingShell step={2} illustration={<OnboardingImage src="/assets/onboarding/interests.webp" width={585} height={780} />} backHref="/onboarding/profile" skipHref="/onboarding/repository">
      <SessionProvider fallback={<Skeleton rows={5} />}>
        <InterestsForm />
      </SessionProvider>
    </OnboardingShell>
  );
}
