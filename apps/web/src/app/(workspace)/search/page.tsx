import { pageTitle } from "@/i18n/server";
import { Suspense } from "react";
import { SearchScreen } from "@/features/search/components/SearchScreen/SearchScreen";

export const generateMetadata = () => pageTitle("검색 · Crowdians");

export default function SearchPage() {
  return <Suspense><SearchScreen /></Suspense>;
}
