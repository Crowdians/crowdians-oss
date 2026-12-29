import { SessionProvider } from "@/features/session/SessionProvider";
import { redirect } from "next/navigation";
import { isSubmissionId as isUuid } from "@/lib/session-path";
import { pageTitle } from "@/i18n/server";
import { OnboardingShell } from "@/components/layout/OnboardingShell/OnboardingShell";
import { ConnectGuide } from "@/features/onboarding/components/ConnectGuide/ConnectGuide";
import { PersonaLetter } from "@/features/onboarding/components/PersonaLetter/PersonaLetter";

export const generateMetadata = () => pageTitle("AI 연결 · Crowdians");


export default async function OnboardingConnectPage({ searchParams }: { searchParams: Promise<{ repository?: string | string[]; method?: string }> }) {
  const { repository, method } = await searchParams;
  if (!isUuid(repository)) redirect("/home");
  const guide = method === "cli" || method === "claude" ? method : undefined;
  const picker = "/onboarding/connect?repository=" + repository;
  return (
    <OnboardingShell
      step={4}
      illustration={<PersonaLetter />}
      backHref={guide ? picker : "/onboarding/repository"}
      backLabel={guide === "claude" ? "다른 연결 방법 보기" : undefined}
      skipHref={guide === "cli" ? "/home" : undefined}
    >
      <SessionProvider fallback={<div aria-busy="true" />}><ConnectGuide repositoryId={repository} picker={picker} method={guide} /></SessionProvider>
    </OnboardingShell>
  );
}
