import { pageTitle } from "@/i18n/server";
import { Suspense } from "react";
import { GraphScreen } from "@/features/graph/components/GraphScreen/GraphScreen";

export const generateMetadata = () => pageTitle("링크 그래프 · Crowdians");

export default async function GraphPage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <Suspense><GraphScreen repositoryId={repositoryId} /></Suspense>;
}
