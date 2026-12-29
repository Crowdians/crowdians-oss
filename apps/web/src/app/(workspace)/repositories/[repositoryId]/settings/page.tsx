import { pageTitle } from "@/i18n/server";
import { RepositorySettings } from "@/features/repository/components/RepositorySettings/RepositorySettings";

export const generateMetadata = () => pageTitle("저장소 설정 · Crowdians");

export default async function SettingsPage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <RepositorySettings repositoryId={repositoryId} />;
}
