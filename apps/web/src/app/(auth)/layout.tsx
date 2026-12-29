import RootLayout from "../SiteLayout";
import type { ReactNode } from "react";
import { AuthSplitLayout } from "@/components/layout/AuthSplitLayout/AuthSplitLayout";

export default function AuthGroupLayout({ children }: { children: ReactNode }) {
  return <RootLayout><AuthSplitLayout>{children}</AuthSplitLayout></RootLayout>;
}

export const metadata = { title: "Crowdians" };
