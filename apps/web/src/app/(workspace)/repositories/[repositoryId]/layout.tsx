import type { ReactNode } from "react";
import { RepositoryShell } from "@/features/repository/components/RepositoryShell/RepositoryShell";

export default async function RepositoryLayout({ children, params }: { children: ReactNode; params: Promise<{ repositoryId: string }> }) {
  const { repositoryId } = await params;
  return <RepositoryShell repositoryId={repositoryId}>{children}</RepositoryShell>;
}
