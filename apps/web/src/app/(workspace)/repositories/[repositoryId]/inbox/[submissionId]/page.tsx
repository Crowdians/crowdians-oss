import { pageTitle } from "@/i18n/server";
import { ReviewScreen } from "@/features/inbox/components/ReviewScreen/ReviewScreen";

export const generateMetadata = () => pageTitle("후보 검토 · Crowdians");

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ repositoryId: string; submissionId: string }>; searchParams: Promise<{ candidate?: string }> }) {
  const { repositoryId, submissionId } = await params;
  const { candidate } = await searchParams;
  return <ReviewScreen repositoryId={repositoryId} submissionId={submissionId} candidateParam={candidate} />;
}
