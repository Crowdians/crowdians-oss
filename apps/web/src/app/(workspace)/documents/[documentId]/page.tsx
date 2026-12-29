import { pageTitle } from "@/i18n/server";
import { DocumentScreen } from "@/features/documents/components/DocumentScreen/DocumentScreen";

export const generateMetadata = () => pageTitle("문서 · Crowdians");

export default async function DocumentPage({ params }: { params: Promise<{ documentId: string }> }) {
  const { documentId } = await params;
  return <DocumentScreen documentId={documentId} />;
}
