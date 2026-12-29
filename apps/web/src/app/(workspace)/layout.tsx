import RootLayout from "../SiteLayout";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell/AppShell";

export default function WorkspaceGroupLayout({ children }: { children: ReactNode }) {
  return <RootLayout><AppShell>{children}</AppShell></RootLayout>;
}

export const metadata = { title: "Crowdians" };
