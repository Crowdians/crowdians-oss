import { pageTitle } from "@/i18n/server";
import { OnboardingImage } from "@/components/layout/OnboardingShell/OnboardingImage";
import { OnboardingShell } from "@/components/layout/OnboardingShell/OnboardingShell";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { RepositoryForm } from "@/features/onboarding/components/RepositoryForm/RepositoryForm";
import { SessionProvider } from "@/features/session/SessionProvider";

export const generateMetadata = () => pageTitle("저장소 만들기 · Crowdians");


export default function OnboardingRepositoryPage() {
  return (
    <OnboardingShell step={3} illustration={<OnboardingImage src="/assets/onboarding/repository.webp" width={585} height={781} />} backHref="/onboarding/interests" skipHref="/home">
      <SessionProvider fallback={<Skeleton rows={4} />}>
        <RepositoryForm />
      </SessionProvider>
    </OnboardingShell>
  );
}
