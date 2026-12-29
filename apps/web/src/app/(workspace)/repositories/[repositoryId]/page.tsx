import { pageTitle } from "@/i18n/server";
import { OverviewScreen } from "@/features/repository/components/OverviewScreen/OverviewScreen";

export const generateMetadata = () => pageTitle("개요 · Crowdians");

export default async function RepositoryOverviewPage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <OverviewScreen repositoryId={repositoryId} />;
}
