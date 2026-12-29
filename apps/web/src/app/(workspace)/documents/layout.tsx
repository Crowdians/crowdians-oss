"use client";

import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { DocumentShell } from "@/features/documents/components/DocumentShell/DocumentShell";

export default function DocumentsLayout({ children }: { children: ReactNode }) {
  const { documentId } = useParams<{ documentId?: string }>();
  return documentId ? <DocumentShell documentId={documentId}>{children}</DocumentShell> : children;
}
