import { NewDocument } from "@/features/documents/components/NewDocument/NewDocument";
import { pageTitle } from "@/i18n/server";

export const generateMetadata = () => pageTitle("새 문서 · Crowdians");

export default async function NewDocumentPage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <NewDocument key={repositoryId} repositoryId={repositoryId} />;
}
