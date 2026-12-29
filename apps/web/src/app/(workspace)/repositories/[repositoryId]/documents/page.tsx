import { redirect } from "next/navigation";

// 기존 문서 목록 북마크도 저장소 패널을 연다.
export default async function RepositoryDocumentsPage({ params }: { params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  redirect(`/repositories/${encodeURIComponent(repositoryId)}?panel=documents`);
}
