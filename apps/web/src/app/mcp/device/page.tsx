import { cookies } from "next/headers";
import { pageTitle } from "@/i18n/server";
import { DeviceApprovalBootstrap } from "@/features/connect/components/DeviceApproval/DeviceApprovalBootstrap";

export const generateMetadata = async () => ({
  ...(await pageTitle("앱 연결 · Crowdians")),
  referrer: "no-referrer" as const,
});

export default async function McpDevicePage() {
  return <DeviceApprovalBootstrap mcpDevice pendingProfile={(await cookies()).has("onboardingPending")} />;
}
