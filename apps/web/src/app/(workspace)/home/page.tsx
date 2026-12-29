import { pageTitle } from "@/i18n/server";
import { HomeConsent } from "@/features/analytics/HomeConsent";
import { HomeScreen } from "@/features/home/components/HomeScreen/HomeScreen";

export const generateMetadata = () => pageTitle("홈 · Crowdians");

export default function HomePage() {
  return <><HomeScreen /><HomeConsent /></>;
}
