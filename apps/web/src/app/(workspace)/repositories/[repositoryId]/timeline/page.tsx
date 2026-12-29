import { pageTitle } from "@/i18n/server";
import { TimelineScreen } from "@/features/timeline/components/TimelineScreen/TimelineScreen";

export const generateMetadata = () => pageTitle("타임라인 · Crowdians");

export default async function TimelinePage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <TimelineScreen repositoryId={repositoryId} />;
}
