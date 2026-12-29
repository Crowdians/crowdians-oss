import { Suspense } from "react";
import { DocumentList } from "@/features/documents/components/DocumentList/DocumentList";
import { pageTitle } from "@/i18n/server";

export const generateMetadata = () => pageTitle("전체 문서 · Crowdians");

export default function DocumentsPage() {
  return <Suspense><DocumentList /></Suspense>;
}
