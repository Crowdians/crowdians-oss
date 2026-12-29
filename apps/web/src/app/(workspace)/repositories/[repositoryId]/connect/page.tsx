import { redirect } from "next/navigation";

export default async function ConnectIndex({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  redirect(`/repositories/${repositoryId}/connect/cli`);
}
