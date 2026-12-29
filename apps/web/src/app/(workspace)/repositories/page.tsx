import { pageTitle } from "@/i18n/server";
import { RepositoryListScreen } from "@/features/repositories/components/RepositoryListScreen/RepositoryListScreen";

export const generateMetadata = () => pageTitle("전체 저장소 목록 · Crowdians");

export default function RepositoriesPage() {
  return <RepositoryListScreen />;
}
