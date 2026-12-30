import { pageTitle } from "@/i18n/server";
import { notFound } from "next/navigation";
import { ConnectScreen } from "@/features/connect/components/ConnectScreen/ConnectScreen";
import { isConnectKind } from "@/features/connect/model/tabs";

export const generateMetadata = () => pageTitle("저장소 연결 · Crowdians");

export default async function ConnectPage({ params }: { params: Promise<{ repositoryId: string; kind: string }> }) {
  const { repositoryId, kind } = await params;
  if (!isConnectKind(kind)) notFound();
  return <ConnectScreen repositoryId={repositoryId} kind={kind} />;
}
