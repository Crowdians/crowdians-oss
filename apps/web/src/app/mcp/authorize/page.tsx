import { pageTitle } from "@/i18n/server";
import { SessionProvider } from "@/features/session/SessionProvider";
import { DeviceApproval } from "@/features/connect/components/DeviceApproval/DeviceApproval";
import { approvalReturn, MCP_AUTHORIZE } from "@/lib/session-path";

export const generateMetadata = async () => ({
  ...(await pageTitle("앱 연결 · Crowdians")),
  referrer: "no-referrer" as const,
});

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<{ request_id?: string | string[] }> }) {
  const id = (await searchParams).request_id;
  const valid = typeof id === "string" && approvalReturn(MCP_AUTHORIZE + "?request_id=" + id);
  return (
    <SessionProvider fallback={<main aria-busy="true" />}>
      <DeviceApproval key={valid || "invalid"} mcpRequestId={valid ? String(id) : ""} />
    </SessionProvider>
  );
}
