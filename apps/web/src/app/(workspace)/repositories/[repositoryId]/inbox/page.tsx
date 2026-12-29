import { pageTitle } from "@/i18n/server";
import { InboxScreen } from "@/features/inbox/components/InboxScreen/InboxScreen";

export const generateMetadata = () => pageTitle("검토함 · Crowdians");

export default async function InboxPage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <InboxScreen repositoryId={repositoryId} />;
}
