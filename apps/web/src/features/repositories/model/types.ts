export type Visibility = "private" | "public";

export type RepositorySummary = {
  id: string;
  name: string;
  description: string | null;
  visibility: Visibility;
  documentCount: number;
  pendingCount: number;
  updatedAt: string;
  startDocumentId: string | null;
};

export type NewRepository = { name: string; description: string };
