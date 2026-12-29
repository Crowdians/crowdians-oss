import { ReviewEntry } from "@/features/review/components/ReviewEntry/ReviewEntry";
import { pageTitle } from "@/i18n/server";
import { ReviewListScreen } from "@/features/review/components/ReviewListScreen/ReviewListScreen";

export const generateMetadata = () => pageTitle("검토할 목록 · Crowdians");

type Params = { submission_id?: string | string[] };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { submission_id } = await searchParams;
  if (submission_id !== undefined) {
    return <ReviewEntry submissionId={submission_id} />;
  }
  return <ReviewListScreen />;
}
