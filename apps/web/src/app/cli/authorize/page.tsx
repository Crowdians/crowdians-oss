import { cookies } from "next/headers";
import { pageTitle } from "@/i18n/server";
import { DeviceApprovalBootstrap } from "@/features/connect/components/DeviceApproval/DeviceApprovalBootstrap";

export const generateMetadata = async () => ({
  ...(await pageTitle("CLI 로그인 · Crowdians")),
  referrer: "no-referrer" as const,
});

export default async function AuthorizePage() {
  return <DeviceApprovalBootstrap pendingProfile={(await cookies()).has("onboardingPending")} />;
}
